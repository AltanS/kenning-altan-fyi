/**
 * The maker: it asks the models and keeps the run. It holds no key and reaches no network. Everything it needs comes
 * in from outside, so a test runs it without a worker.
 */
import type { AskRequest, ModelRef } from '#app/lib/ai/model/port';
import { newCourseId } from '../assemble';
import { planDraft, type PlanDraft } from '../draft';
import { guessPrice, guessRest, STEP_TOKENS, type Prices } from '../estimate';
import { ownCourseSchema, type OwnCourse } from '../format';
import { maxTokensOf } from '../maker-port';
import { knownPrice, refName, type MakerPort, type ModelFacts } from '../model-facts';
import { PROMPT_VERSION } from '../prompts';
import { planOf } from '../rewrite';
import {
  createRun,
  forgetFailedParts,
  MakerStop,
  nextWay,
  NOT_STARTED,
  withinSize,
  type MakerModels,
  type MakerState,
  type PartProgress,
  type RunPorts,
} from '../run';
import { checkBounds } from './bounds';
import type { MakerCommand, MakerEvent, RunStatus, RunView } from './protocol';

/** The device-only place of the store (app/lib/store/maker-store.ts). */
export interface MakerStore {
  readRun: () => Promise<MakerState | null>;
  writeRun: (state: MakerState | null) => Promise<void>;
}

export interface MakerDeps {
  /** The models of the learner, over the port to the page (port-models.ts). */
  models: MakerPort;
  store: (database: string) => MakerStore;
  emit: (event: MakerEvent) => void;
  wait: (ms: number) => Promise<void>;
  now: () => number;
  random: () => number;
  /** One run at a time over all tabs, so that two of them pay nothing twice. */
  lock: (work: () => Promise<void>) => Promise<void>;
}

const DONE = 'course';

/** For a replay: the run is told never to ask, and this says so if it does. */
async function neverAsked(): Promise<never> {
  throw new Error('A replay asks nothing.');
}
const NOBODY: MakerPort = { ask: neverAsked, about: neverAsked, words: neverAsked };

/** Why a run stands still. */
type Halted = Pick<RunView, 'problem' | 'problemAt' | 'isLost'>;
const NOT_HALTED: Halted = { problem: null, problemAt: null, isLost: false };
const HALTED_BY_US: Halted = { ...NOT_HALTED, problem: 'failed' };

function savedCourse(state: MakerState): OwnCourse | null {
  const text = state.answers[DONE];
  if (text === undefined) return null;
  const read = ownCourseSchema.safeParse(JSON.parse(text));
  return read.success ? read.data : null;
}

function savedPlan(state: MakerState): PlanDraft | null {
  const text = state.answers.plan;
  return text === undefined ? null : withinSize(planDraft.parse(JSON.parse(text)), state.size);
}

export function createMaker({ models, store: openStore, emit, wait, now, random, lock }: MakerDeps) {
  let store: MakerStore | null = null;
  let state: MakerState | null = null;
  /** What the page said last about each model, by `refName`. A price that is not in here is unknown. */
  const facts = new Map<string, ModelFacts | null>();
  /** The progress of each part, by its place in the plan. */
  let parts = new Map<number, PartProgress>();
  let halted = NOT_HALTED;
  let isBusy = false;
  let isStopped = false;
  /** Ends every call of a run that is thrown away. */
  let controller = new AbortController();
  /** Ends the calls that cost nothing when the learner says "Stop". */
  let stopping = new AbortController();
  let working: Promise<void> = Promise.resolve();

  const pricesOf = ({ advanced, fast }: MakerModels): Prices => ({ advanced: knownPrice(facts.get(refName(advanced))), fast: knownPrice(facts.get(refName(fast))) });
  const isFreeModel = (ref: ModelRef): boolean => facts.get(refName(ref))?.info?.priceFrom === 'free';

  async function learn(ref: ModelRef): Promise<ModelFacts | null> {
    const found = await models.about(ref);
    facts.set(refName(ref), found);
    return found;
  }

  /** Asks anew about both models: a connection may have come or gone, and a price may have changed. */
  async function learnBoth({ advanced, fast }: MakerModels): Promise<void> {
    await Promise.all([learn(advanced), learn(fast)]);
  }

  async function about(ref: ModelRef): Promise<ModelFacts | null> {
    return facts.get(refName(ref)) ?? learn(ref);
  }

  /** A paid call ends by itself and its answer is kept. A free one is stopped: the model of the device is needed elsewhere. */
  function ask(ref: ModelRef, request: AskRequest) {
    const signal = isFreeModel(ref) ? AbortSignal.any([controller.signal, stopping.signal]) : controller.signal;
    return models.ask(ref, { ...request, signal });
  }

  function statusOf(current: MakerState): RunStatus {
    if (savedCourse(current) !== null) return 'done';
    const plan = savedPlan(current);
    if (isBusy && !isStopped) return plan === null ? 'planning' : 'making';
    if (plan?.answer === 'ask') return 'question';
    if (plan?.answer === 'refuse') return 'refused';
    if (plan !== null && !current.approved && halted.problem === null) return 'planned';
    return 'stopped';
  }

  /** The parts that this run writes, by their place in the plan. */
  function partsOf(current: MakerState): { index: number; title: string }[] {
    const plan = savedPlan(current);
    if (plan?.answer !== 'course') return [];
    const all = plan.parts.map(({ title }, index) => ({ index, title }));
    const { rewrite } = current;
    return rewrite === null ? all : all.filter(({ index }) => rewrite.course.parts[index]?.id === rewrite.partId);
  }

  function roomOfPart(current: MakerState): number {
    const writer = facts.get(refName(current.models.advanced));
    if (!writer?.info) return maxTokensOf('part', writer?.cls ?? 'capable');
    return nextWay('part', { state: current, facts: { cls: writer.cls, info: writer.info } }).maxTokens;
  }

  /** What is left to pay, and by how much the limit must grow for it: the guess plus one largest call. */
  function moneyOf(current: MakerState): Pick<RunView, 'estimateUsd' | 'restUsd' | 'allowUsd'> {
    const chosen = pricesOf(current.models);
    const listed = partsOf(current);
    const guess = guessPrice(chosen, current.size);
    const unfinished = listed
      .filter(({ index }) => parts.get(index)?.step !== 'done')
      .map(({ index }) => ({
        isWritten: !current.failedParts.includes(index) && Object.keys(current.answers).some((step) => step.startsWith(`part:${index + 1}.`)),
      }));
    const rest = guessRest(chosen, unfinished);
    const largest = chosen.advanced === undefined ? null : STEP_TOKENS.part.input * chosen.advanced.prompt + roomOfPart(current) * chosen.advanced.completion;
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
    const { wish, size, startedAt, rewrite, spentUsd, limitUsd } = current;
    return {
      status,
      wish,
      models: current.models,
      size,
      startedAt,
      rewrite: rewrite === null ? null : { courseId: rewrite.course.id, partId: rewrite.partId },
      plan,
      reply: plan?.reply ?? null,
      parts: partsOf(current).map(({ index, title }) => Object.assign({ title }, parts.get(index) ?? NOT_STARTED)),
      spentUsd,
      limitUsd,
      isFree: isFreeModel(current.models.advanced) && isFreeModel(current.models.fast),
      ...moneyOf(current),
      ...(status === 'stopped' ? halted : NOT_HALTED),
      course: savedCourse(current),
    };
  }

  function portsFor(current: MakerState, asked: MakerPort): RunPorts {
    const isCurrent = (): boolean => state === current;
    return {
      ...asked,
      // A run that was discarded must not come back into the store.
      save: async (next) => {
        if (isCurrent()) await theStore().writeRun(next);
      },
      wait,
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
    const run = createRun(current, { ...portsFor(current, NOBODY), onPart: (index, progress) => void into.set(index, progress) }, { isSavedOnly: true });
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

  function theStore(): MakerStore {
    if (store === null) throw new Error('The maker was not opened.');
    return store;
  }

  async function open(database: string): Promise<void> {
    store = openStore(database);
    state = await store.readRun();
    if (state !== null) await replay(state, parts);
    emitRun();
  }

  /** The run is on the screen before this answers: a list of models can take its time. */
  async function learnKept(): Promise<void> {
    if (state === null) return;
    await learnBoth(state.models);
    emitRun();
  }

  /** Runs one step of the current state and says how it ended. */
  async function work(current: MakerState, step: 'plan' | 'make'): Promise<void> {
    await learnBoth(current.models);
    const run = createRun(current, portsFor(current, { ask, about, words: models.words }));
    try {
      if (step === 'make') {
        await keepCourse(current, await run.make());
        return;
      }
      await run.plan();
    } catch (cause) {
      halted = cause instanceof MakerStop ? { problem: cause.problem, problemAt: cause.at, isLost: cause.isLost } : HALTED_BY_US;
    }
  }

  /** One after the other: a "go" after a "stop" waits for the calls that are still on their way. */
  function queue(current: MakerState, step: 'plan' | 'make'): Promise<void> {
    const before = working;
    working = (async () => {
      await before;
      if (state !== current) return;
      isBusy = true;
      isStopped = false;
      stopping = new AbortController();
      halted = NOT_HALTED;
      parts = new Map();
      emitRun();
      try {
        await lock(() => work(current, step));
      } catch {
        halted = HALTED_BY_US;
      }
      isBusy = false;
      if (state === current) emitRun();
    })();
    return working;
  }

  function newState({ wish, models: chosen, limitUsd, size }: Omit<Extract<MakerCommand, { type: 'plan' }>, 'type'>): MakerState {
    return {
      version: 2,
      courseId: newCourseId(random),
      day: new Date(now()).toISOString().slice(0, 10),
      startedAt: now(),
      wish,
      size,
      models: chosen,
      limitUsd,
      spentUsd: 0,
      approved: false,
      failedParts: [],
      rewrite: null,
      answers: {},
      writers: {},
      cuts: {},
      openChecks: [],
    };
  }

  /** The run that writes one part of a saved course: its plan is the course, so none is asked for. */
  function rewriteState({ course, partId, note, models: chosen, limitUsd }: Extract<MakerCommand, { type: 'rewrite' }>): MakerState {
    const wish = { request: course.title, lang: course.lang, explainIn: course.explainIn, level: course.level };
    const base = newState({ wish, models: chosen, limitUsd, size: 'course' });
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

  async function go({ limitUsd, models: chosen }: Extract<MakerCommand, { type: 'go' }>): Promise<void> {
    if (state === null || savedCourse(state) !== null) {
      emitRun();
      return;
    }
    // The run reads both from the state before every call, so they also count while it writes.
    state.limitUsd = limitUsd ?? state.limitUsd;
    state.models = chosen ?? state.models;
    await theStore().writeRun(state);
    if (isBusy && !isStopped) {
      await learnBoth(state.models);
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
      stopping.abort();
      await keepCourse(current, course);
    }
    emitRun();
  }

  /** The store is read before any other command, or a new plan would be lost under the old run. */
  let opened: Promise<void> = Promise.resolve();

  async function handle(command: MakerCommand): Promise<void> {
    if (command.type === 'open') {
      opened = open(command.database);
      await opened;
      return learnKept();
    }
    await opened;
    checkBounds(command);
    switch (command.type) {
      case 'plan':
        return begin(newState(command), 'plan');
      case 'rewrite':
        if (!command.course.parts.some((part) => part.id === command.partId)) throw new Error(`The course has no part ${command.partId}.`);
        return begin(rewriteState(command), 'make');
      case 'go':
        return go(command);
      case 'finish':
        return finish();
      case 'stop':
        isStopped = true;
        halted = { ...NOT_HALTED, problem: 'stopped' };
        stopping.abort();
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
