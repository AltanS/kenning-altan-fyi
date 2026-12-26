/**
 * The maker: it holds the key, asks the models and keeps the run. Everything it needs comes in from outside, so
 * a test runs it without a worker and without a network.
 */
import { newCourseId } from '../assemble';
import { planDraft } from '../draft';
import { guessPrice, guessRest, STEP_TOKENS, type Price, type Prices } from '../estimate';
import { OWN_COURSE_PARTS, ownCourseSchema, type OwnCourse } from '../format';
import { LISTED_PRICES } from '../listed-prices';
import type { MakerProblem } from '../problem';
import { PROMPT_VERSION } from '../prompts';
import { planOf } from '../rewrite';
import { createRun, forgetFailedParts, MAX_TOKENS, MakerStop, NOT_STARTED, type MakerState, type PartProgress, type RunPorts } from '../run';
import { checkBounds } from './bounds';
import type { OpenRouter } from './openrouter';
import type { Account, MakerCommand, MakerEvent, RunStatus, RunView } from './protocol';

/** The device-only places of the store (app/lib/store/maker-store.ts). */
export interface MakerStore {
  readKey: () => Promise<string | null>;
  writeKey: (key: string | null) => Promise<void>;
  readRun: () => Promise<MakerState | null>;
  writeRun: (state: MakerState | null) => Promise<void>;
}

export interface MakerDeps {
  router: OpenRouter;
  store: (database: string) => MakerStore;
  emit: (event: MakerEvent) => void;
  wait: (ms: number) => Promise<void>;
  now: () => number;
  random: () => number;
  /** One run at a time over all tabs, so that two of them pay nothing twice. */
  lock: (work: () => Promise<void>) => Promise<void>;
}

/** For a model whose price is unknown. Dear on purpose: the limit must rather stop too early. */
const UNKNOWN_PRICE: Price = { prompt: 5 / 1e6, completion: 25 / 1e6 };

const DONE = 'course';

/** For a replay: the run is told never to ask, and this says so if it does. */
async function neverAsked(): Promise<never> {
  throw new Error('A replay asks nothing.');
}

function savedCourse(state: MakerState): OwnCourse | null {
  const text = state.answers[DONE];
  if (text === undefined) return null;
  const read = ownCourseSchema.safeParse(JSON.parse(text));
  return read.success ? read.data : null;
}

function savedPlan(state: MakerState) {
  const text = state.answers.plan;
  return text === undefined ? null : planDraft.parse(JSON.parse(text));
}

export function createMaker({ router, store: openStore, emit, wait, now, random, lock }: MakerDeps) {
  let store: MakerStore | null = null;
  let key: string | null = null;
  let account: Account = { connected: false };
  let state: MakerState | null = null;
  let prices = LISTED_PRICES;
  let hasPricesOfToday = false;
  /** The pair that the page asked a price for last. */
  let priced: MakerState['models'] | null = null;
  /** The progress of each part, by its place in the plan. */
  let parts = new Map<number, PartProgress>();
  let problem: MakerProblem | null = null;
  let isBusy = false;
  let isStopped = false;
  let controller = new AbortController();
  let working: Promise<void> = Promise.resolve();

  const priceOf = (model: string): Price => prices.get(model) ?? UNKNOWN_PRICE;
  const pricesOf = ({ advanced, fast }: MakerState['models']): Prices => ({ advanced: prices.get(advanced), fast: prices.get(fast) });

  /** Without a key nothing goes to the provider, also not the question what its models cost. */
  async function loadPrices(): Promise<void> {
    if (key === null || hasPricesOfToday) return;
    const today = await router.prices();
    if (today.size === 0) return;
    prices = today;
    hasPricesOfToday = true;
  }

  function emitPrice(): void {
    if (priced !== null) emit({ type: 'price', models: priced, price: guessPrice(pricesOf(priced)) });
  }

  function statusOf(current: MakerState): RunStatus {
    if (savedCourse(current) !== null) return 'done';
    const plan = savedPlan(current);
    if (isBusy && !isStopped) return plan === null ? 'planning' : 'making';
    if (plan?.answer === 'ask') return 'question';
    if (plan?.answer === 'refuse') return 'refused';
    if (plan !== null && !current.approved && problem === null) return 'planned';
    return 'stopped';
  }

  /** The parts that this run writes, by their place in the plan. */
  function partsOf(current: MakerState): { index: number; title: string }[] {
    const plan = savedPlan(current);
    if (plan?.answer !== 'course') return [];
    const all = plan.parts.slice(0, OWN_COURSE_PARTS).map(({ title }, index) => ({ index, title }));
    const { rewrite } = current;
    return rewrite === null ? all : all.filter(({ index }) => rewrite.course.parts[index]?.id === rewrite.partId);
  }

  /** What is left to pay, and by how much the limit must grow for it: the guess plus one largest call. */
  function moneyOf(current: MakerState): Pick<RunView, 'estimateUsd' | 'restUsd' | 'allowUsd'> {
    const chosen = pricesOf(current.models);
    const listed = partsOf(current);
    const guess = guessPrice(chosen);
    const unfinished = listed
      .filter(({ index }) => parts.get(index)?.step !== 'done')
      .map(({ index }) => ({
        isWritten: !current.failedParts.includes(index) && Object.keys(current.answers).some((step) => step.startsWith(`part:${index + 1}.`)),
      }));
    const rest = guessRest(chosen, unfinished);
    const largest = chosen.advanced === undefined ? null : STEP_TOKENS.part.input * chosen.advanced.prompt + MAX_TOKENS.part * chosen.advanced.completion;
    const missing = rest === null || largest === null || rest === 0 ? 0 : current.spentUsd + rest + largest - current.limitUsd;
    return {
      estimateUsd: guess === null || listed.length === 0 ? null : guess.planUsd + listed.length * guess.partUsd,
      restUsd: listed.length === 0 ? null : rest,
      // Whole tens of cents, upwards.
      allowUsd: rest === null || largest === null ? null : Math.ceil(Math.max(0, missing) * 10) / 10,
    };
  }

  function viewOf(current: MakerState): RunView {
    const plan = savedPlan(current);
    const status = statusOf(current);
    const { wish, models, startedAt, rewrite, spentUsd, limitUsd } = current;
    return {
      status,
      wish,
      models,
      startedAt,
      rewrite: rewrite === null ? null : { courseId: rewrite.course.id, partId: rewrite.partId },
      plan,
      reply: plan?.reply ?? null,
      parts: partsOf(current).map(({ index, title }) => Object.assign({ title }, parts.get(index) ?? NOT_STARTED)),
      spentUsd,
      limitUsd,
      ...moneyOf(current),
      problem: status === 'stopped' ? problem : null,
      course: savedCourse(current),
    };
  }

  function portsFor(current: MakerState, ask: RunPorts['ask']): RunPorts {
    const isCurrent = (): boolean => state === current;
    return {
      ask,
      // A run that was discarded must not come back into the store.
      save: async (next) => {
        if (isCurrent()) await theStore().writeRun(next);
      },
      wait,
      priceOf,
      isStopped: () => isStopped || controller.signal.aborted,
      onPart: (index, progress) => {
        parts.set(index, progress);
        if (isCurrent()) emitRun();
      },
      onSpent: () => {
        if (isCurrent()) emitRun();
      },
    };
  }

  /** Reads what the saved answers give, and asks nothing: the progress of the parts, and the course of the ready ones. */
  async function replay(current: MakerState, into: Map<number, PartProgress>): Promise<OwnCourse | null> {
    if (savedPlan(current)?.answer !== 'course') return null;
    const run = createRun(current, { ...portsFor(current, neverAsked), onPart: (index, progress) => void into.set(index, progress) }, { isSavedOnly: true });
    try {
      return await run.ready();
    } catch (cause) {
      if (cause instanceof MakerStop) return null;
      throw cause;
    }
  }

  async function keepCourse(current: MakerState, course: OwnCourse): Promise<void> {
    // A course that "finish" made while calls were on their way stays: the page may have saved it already.
    if (current.answers[DONE] !== undefined) return;
    current.answers[DONE] = JSON.stringify(course);
    if (state === current) await theStore().writeRun(current);
  }

  const emitRun = (): void => emit({ type: 'run', run: state === null ? null : viewOf(state) });
  const emitAccount = (failure: MakerProblem | null = null): void => emit({ type: 'account', account, problem: failure });

  function theStore(): MakerStore {
    if (store === null) throw new Error('The maker was not opened.');
    return store;
  }

  function forgetKey(): void {
    key = null;
    account = { connected: false };
  }

  /** Takes a key when the provider knows it. */
  async function adopt(candidate: string, stay: boolean): Promise<void> {
    const answer = await router.keyInfo(candidate);
    if (!answer.ok) {
      emitAccount(answer.problem);
      return;
    }
    key = candidate;
    const warning = answer.info.limitUsd === null ? 'no-limit' : null;
    const isKept = stay && warning === null;
    account = { connected: true, stayConnected: isKept, warning, ...answer.info };
    await theStore().writeKey(isKept ? candidate : null);
    emitAccount();
    await loadPrices();
    emitPrice();
    emitRun();
  }

  async function refresh(): Promise<void> {
    if (key === null || !account.connected) {
      emitAccount();
      return;
    }
    const answer = await router.keyInfo(key);
    if (answer.ok) {
      // A limit that was taken off at the provider: the key is not kept any longer.
      const warning = answer.info.limitUsd === null ? 'no-limit' : null;
      account = { ...account, ...answer.info, warning, stayConnected: account.stayConnected && warning === null };
      if (warning !== null) await theStore().writeKey(null);
    }
    else if (answer.problem === 'key-ended') {
      forgetKey();
      await theStore().writeKey(null);
    }
    emitAccount(answer.ok ? null : answer.problem);
  }

  async function open(database: string): Promise<void> {
    store = openStore(database);
    state = await store.readRun();
    if (state !== null) {
      await loadPrices();
      await replay(state, parts);
    }
    const kept = key === null ? await store.readKey() : null;
    if (kept !== null) await adopt(kept, true);
    else emitAccount();
    emitRun();
  }

  /** Runs one step of the current state and says how it ended. */
  async function work(current: MakerState, step: 'plan' | 'make'): Promise<void> {
    const apiKey = key;
    if (apiKey === null) {
      problem = 'not-connected';
      return;
    }
    const { signal } = controller;
    const run = createRun(current, portsFor(current, (input) => router.ask(input, { key: apiKey, signal })));
    await loadPrices();
    try {
      if (step === 'plan') await run.plan();
      else await keepCourse(current, await run.make());
    } catch (cause) {
      problem = cause instanceof MakerStop ? cause.problem : 'failed';
      if (problem === 'key-ended') {
        forgetKey();
        await theStore().writeKey(null);
        emitAccount('key-ended');
      }
    }
    await refresh();
  }

  /** One after the other: a "go" after a "stop" waits for the calls that are still on their way. */
  function queue(current: MakerState, step: 'plan' | 'make'): Promise<void> {
    const before = working;
    working = (async () => {
      await before;
      if (state !== current) return;
      isBusy = true;
      isStopped = false;
      problem = null;
      parts = new Map();
      emitRun();
      try {
        await lock(() => work(current, step));
      } catch {
        problem = 'failed';
      }
      isBusy = false;
      if (state === current) emitRun();
    })();
    return working;
  }

  function newState({ wish, models, limitUsd }: Pick<Extract<MakerCommand, { type: 'plan' }>, 'wish' | 'models' | 'limitUsd'>): MakerState {
    return {
      version: 1,
      courseId: newCourseId(random),
      day: new Date(now()).toISOString().slice(0, 10),
      startedAt: now(),
      wish,
      models,
      limitUsd,
      spentUsd: 0,
      approved: false,
      failedParts: [],
      rewrite: null,
      answers: {},
      writers: {},
    };
  }

  /** The run that writes one part of a saved course: its plan is the course, so none is asked for. */
  function rewriteState({ course, partId, note, models, limitUsd }: Extract<MakerCommand, { type: 'rewrite' }>): MakerState {
    const wish = { request: course.title, lang: course.lang, explainIn: course.explainIn, level: course.level };
    const base = newState({ wish, models, limitUsd });
    return {
      ...base,
      courseId: course.id,
      approved: true,
      rewrite: { course: { ...course, madeBy: { ...course.madeBy, promptVersion: PROMPT_VERSION } }, partId, note },
      answers: { plan: JSON.stringify(planOf(course)) },
    };
  }

  /** Takes the place of the run of before. */
  async function begin(next: MakerState, step: 'plan' | 'make'): Promise<void> {
    controller.abort();
    controller = new AbortController();
    state = next;
    parts = new Map();
    await theStore().writeRun(next);
    return queue(next, step);
  }

  async function go({ limitUsd, models }: Extract<MakerCommand, { type: 'go' }>): Promise<void> {
    if (state === null || savedCourse(state) !== null) {
      emitRun();
      return;
    }
    // The run reads both from the state before every call, so they also count while it writes.
    state.limitUsd = limitUsd ?? state.limitUsd;
    state.models = models ?? state.models;
    await theStore().writeRun(state);
    if (isBusy && !isStopped) {
      emitRun();
      return;
    }
    const plan = savedPlan(state);
    // A tab that closed while the plan was asked for: the learner has not seen it, so it is not written yet.
    if (plan === null) return queue(state, 'plan');
    if (plan.answer !== 'course') {
      emitRun();
      return;
    }
    forgetFailedParts(state);
    state.approved = true;
    await theStore().writeRun(state);
    await queue(state, 'make');
  }

  async function finish(): Promise<void> {
    const current = state;
    if (current === null || current.rewrite !== null || savedCourse(current) !== null) {
      emitRun();
      return;
    }
    // Into a map of its own, so that a run that is writing keeps its progress.
    const course = await replay(current, new Map());
    // Nothing is ready: the run goes on as it was.
    if (course !== null) {
      isStopped = true;
      await keepCourse(current, course);
    }
    emitRun();
  }

  /** The store is read before any other command, or a new plan would be lost under the old run. */
  let opened: Promise<void> = Promise.resolve();

  async function handle(command: MakerCommand): Promise<void> {
    if (command.type === 'open') {
      opened = open(command.database);
      return opened;
    }
    await opened;
    checkBounds(command);
    switch (command.type) {
      case 'connect': {
        const fresh = await router.exchange(command);
        if (fresh === null) {
          emitAccount('connect-failed');
          return;
        }
        return adopt(fresh, command.stay);
      }
      case 'paste-key':
        return adopt(command.key.trim(), command.stay);
      case 'stay':
        if (account.connected) account = { ...account, stayConnected: command.stay && account.warning === null };
        await theStore().writeKey(account.connected && account.stayConnected ? key : null);
        emitAccount();
        return;
      case 'disconnect':
        controller.abort();
        controller = new AbortController();
        forgetKey();
        await theStore().writeKey(null);
        emitAccount();
        return;
      case 'refresh':
        return refresh();
      case 'plan':
        return begin(newState(command), 'plan');
      case 'rewrite':
        if (!command.course.parts.some((part) => part.id === command.partId)) throw new Error(`The course has no part ${command.partId}.`);
        return begin(rewriteState(command), 'make');
      case 'go':
        return go(command);
      case 'finish':
        return finish();
      case 'price':
        priced = command.models;
        await loadPrices();
        emitPrice();
        return;
      case 'stop':
        isStopped = true;
        problem = 'stopped';
        emitRun();
        return;
      case 'discard':
        controller.abort();
        controller = new AbortController();
        state = null;
        await theStore().writeRun(null);
        emitRun();
    }
  }

  return { handle };
}
