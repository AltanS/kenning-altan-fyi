/**
 * The maker: it holds the key, asks the models and keeps the run. Everything it needs comes in from outside, so
 * a test runs it without a worker and without a network.
 */
import { newCourseId } from '../assemble';
import { planDraft } from '../draft';
import { ownCourseSchema, type OwnCourse } from '../format';
import type { MakerProblem } from '../problem';
import { createRun, estimateUsd, forgetFailedParts, MakerStop, type MakerState, type PartStep, type Price } from '../run';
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
  let prices: ReadonlyMap<string, Price> = new Map();
  let parts: PartStep[] = [];
  let problem: MakerProblem | null = null;
  let isBusy = false;
  let isStopped = false;
  let controller = new AbortController();
  let working: Promise<void> = Promise.resolve();

  const priceOf = (model: string): Price => prices.get(model) ?? UNKNOWN_PRICE;

  function statusOf(current: MakerState): RunStatus {
    if (savedCourse(current) !== null) return 'done';
    const plan = savedPlan(current);
    if (isBusy && !isStopped) return plan === null ? 'planning' : 'making';
    if (plan?.answer === 'ask') return 'question';
    if (plan?.answer === 'refuse') return 'refused';
    if (plan !== null && !current.approved && problem === null) return 'planned';
    return 'stopped';
  }

  function viewOf(current: MakerState): RunView {
    const plan = savedPlan(current);
    const status = statusOf(current);
    return {
      status,
      wish: current.wish,
      plan,
      reply: plan?.reply ?? null,
      parts: plan?.answer === 'course' ? plan.parts.slice(0, 4).map(({ title }, index) => ({ title, step: status === 'done' ? 'done' : (parts[index] ?? 'waiting') })) : [],
      spentUsd: current.spentUsd,
      limitUsd: current.limitUsd,
      estimateUsd: plan?.answer === 'course' ? estimateUsd({ parts: plan.parts.length, advanced: priceOf(current.models.advanced), fast: priceOf(current.models.fast) }) : null,
      problem: status === 'stopped' ? problem : null,
      course: savedCourse(current),
    };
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
    account = { connected: true, stayConnected: stay, ...answer.info };
    await theStore().writeKey(stay ? candidate : null);
    emitAccount();
  }

  async function refresh(): Promise<void> {
    if (key === null || !account.connected) {
      emitAccount();
      return;
    }
    const answer = await router.keyInfo(key);
    if (answer.ok) account = { ...account, ...answer.info };
    else if (answer.problem === 'key-ended') {
      forgetKey();
      await theStore().writeKey(null);
    }
    emitAccount(answer.ok ? null : answer.problem);
  }

  async function open(database: string): Promise<void> {
    store = openStore(database);
    state = await store.readRun();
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
    const isCurrent = (): boolean => state === current;
    const run = createRun(current, {
      ask: (input) => router.ask(input, { key: apiKey, signal }),
      // A run that was discarded must not come back into the store.
      save: async (next) => {
        if (isCurrent()) await theStore().writeRun(next);
      },
      wait,
      priceOf,
      isStopped: () => isStopped || signal.aborted,
      onPart: (index, value) => {
        parts[index] = value;
        if (isCurrent()) emitRun();
      },
      onSpent: () => {
        if (isCurrent()) emitRun();
      },
    });
    if (prices.size === 0) prices = await router.prices();
    try {
      if (step === 'plan') await run.plan();
      else {
        const course = await run.make();
        current.answers[DONE] = JSON.stringify(course);
        if (isCurrent()) await theStore().writeRun(current);
      }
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
      parts = [];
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

  function newState({ wish, models, limitUsd }: Extract<MakerCommand, { type: 'plan' }>): MakerState {
    return {
      version: 1,
      courseId: newCourseId(random),
      day: new Date(now()).toISOString().slice(0, 10),
      wish,
      models,
      limitUsd,
      spentUsd: 0,
      approved: false,
      failedParts: [],
      answers: {},
    };
  }

  async function go(): Promise<void> {
    if (state === null || (isBusy && !isStopped)) {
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

  /** The store is read before any other command, or a new plan would be lost under the old run. */
  let opened: Promise<void> = Promise.resolve();

  async function handle(command: MakerCommand): Promise<void> {
    if (command.type === 'open') {
      opened = open(command.database);
      return opened;
    }
    await opened;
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
        if (account.connected) account = { ...account, stayConnected: command.stay };
        await theStore().writeKey(command.stay ? key : null);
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
        controller.abort();
        controller = new AbortController();
        state = newState(command);
        await theStore().writeRun(state);
        return queue(state, 'plan');
      case 'go':
        return go();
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
