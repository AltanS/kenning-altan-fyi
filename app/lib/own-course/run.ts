/**
 * The run of one course as a state machine. Network, store and clock come in from outside.
 *
 * THE STATE IS THE LIST OF ANSWERS. Every answer of a model is saved under the name of its step, and the run
 * reads a saved answer instead of asking again. So going on after a closed tab is the same code as the first
 * time, and it pays nothing twice.
 */
import { z } from 'zod';

import { priceForLimit, type AskRequest, type ModelRef } from '#app/lib/ai/model/port';
import type { ModelClass } from '#app/lib/ai/tutor/ask-table';
import { EXPLAIN_LANGS, LANGS } from '#app/lib/lang';
import { expand } from '#app/lib/tutor/check/expand';
import { normalise } from '#app/lib/tutor/check/normalise';
import { buildCourse, formatFaults, itemFaults, mistakeId, newItemId, toOwnDialogue, toOwnItem, toOwnPart, withCleanIds } from './assemble';
import { doubtsOf, fullSentence, isNamedWrong, isPlainMiss, isSolved, toExercise } from './check';
import { jsonAskOf, partDraft, planDraft, rulingDraft, solverDraft, wrongCheckDraft, type ItemDraft, type PlanDraft } from './draft';
import { ITEMS_PER_PART, LEVELS, OWN_COURSE_PARTS, ownCourseSchema, writerSchema, type OwnCourse, type OwnItem, type OwnPart, type Writer } from './format';
import { MAKER_THINKING, makerAnswerOf, WRITER_FORM, type MakerStepKind } from './maker-port';
import type { MakerPort, ModelFacts } from './model-facts';
import type { RunProblem } from './problem';
import { EXERCISES_ASKED, partPrompt, planPrompt, PROMPT_VERSION, rulingPrompt, solverPrompt, solverTask, wrongCheckPrompt, type Doubt, type Prompt, type WrongTask } from './prompts';
import { withNewPart, type Rewritten } from './rewrite';
import { joinWriters, writerOf } from './writers';

const modelRefSchema = z.object({ connectionId: z.string().min(1), model: z.string().min(1) });

export const makerStateSchema = z.object({
  /** 1 was a run with the OpenRouter key inside the maker. Course mode had not been released, so it counts as none. */
  version: z.literal(2),
  courseId: z.string(),
  day: z.string(),
  /** When the run began, ms since 1970. */
  startedAt: z.number().default(0),
  wish: z.object({
    request: z.string(),
    lang: z.enum(LANGS),
    explainIn: z.enum(EXPLAIN_LANGS),
    level: z.enum(LEVELS).nullable(),
    asked: z.object({ question: z.string(), answer: z.string() }).nullable().optional(),
  }),
  /** 'lesson': one part, for the tutor. */
  size: z.enum(['course', 'lesson']),
  models: z.object({ advanced: modelRefSchema, fast: modelRefSchema }),
  limitUsd: z.number(),
  spentUsd: z.number(),
  /** The learner has seen the plan and said go. */
  approved: z.boolean(),
  /** Parts that kept too few exercises. "Go" writes them anew. */
  failedParts: z.array(z.number()).default([]),
  /** Set when the run writes one part of a saved course again. */
  rewrite: z.object({ course: ownCourseSchema, partId: z.string(), note: z.string().nullable() }).nullable().default(null),
  /** The JSON text of each answer, by the name of its step. */
  answers: z.record(z.string(), z.string()),
  /** The model that gave each answer. A learner may change the models in the middle of a run. */
  writers: z.record(z.string(), writerSchema).default({}),
});

export type MakerState = z.infer<typeof makerStateSchema>;

/** The two models of a run: one writes, the other reads what it wrote. */
export type MakerModels = MakerState['models'];
export type MakerTier = keyof MakerModels;
export type MakerSize = MakerState['size'];

export type PartStep = 'waiting' | 'writing' | 'solving' | 'ruling' | 'done' | 'failed';

/** One change that the check of an exercise led to. Every text is model text: show it as data. */
export interface PartChange {
  /** What the second reader answered, null when it gave nothing. */
  given: string | null;
  /** The first right answer of the exercise as it was. */
  key: string;
  reason: string | null;
  isLeftOut: boolean;
}

export interface PartProgress {
  step: PartStep;
  /** Exercises the writer wrote. 0 until the part is there. */
  written: number;
  /** Solved by the second reader without the key. */
  solved: number;
  changed: number;
  leftOut: number;
  changes: PartChange[];
}

export const NOT_STARTED: PartProgress = { step: 'waiting', written: 0, solved: 0, changed: 0, leftOut: 0, changes: [] };

export interface MadePart extends Rewritten {
  index: number;
}

export interface RunOptions {
  /** Ask nothing: read what the saved answers give. For the progress after a closed tab, and for "finish". */
  isSavedOnly?: boolean;
}

export interface RunPorts extends MakerPort {
  save: (state: MakerState) => Promise<void>;
  wait: (ms: number) => Promise<void>;
  /** True after "Stop": no new call starts. A call that is on its way is paid, so its answer is kept. */
  isStopped: () => boolean;
  onPart: (index: number, progress: PartProgress) => void;
  onSpent: () => void;
}

/** What a stop is about, besides its problem. */
interface StopDetails {
  /** The model that did not answer. null: it is not about a model. */
  at?: ModelRef | null;
  /** The question went out and no answer came back, so it may have been paid. Only a tap of the learner asks again. */
  isLost?: boolean;
}

export class MakerStop extends Error {
  readonly at: ModelRef | null;
  readonly isLost: boolean;

  constructor(
    readonly problem: RunProblem,
    { at = null, isLost = false }: StopDetails = {},
  ) {
    super(problem);
    this.name = 'MakerStop';
    this.at = at;
    this.isLost = isLost;
  }
}

/** These are about one part or one answer. After any other one the next question would only fail too, or be paid for nothing. */
const ONLY_THIS_PART: ReadonlySet<RunProblem> = new Set<RunProblem>(['limit', 'part-failed', 'refused', 'cut-off', 'unreadable', 'too-long']);

interface CallInput<Schema extends z.ZodType> {
  step: string;
  kind: MakerStepKind;
  schema: Schema;
  /** By the class of the model that is asked: the learner may change it between two tries. */
  prompt: (cls: ModelClass) => Prompt;
}

/** About three letters of these texts make one token. Too many tokens here only stops a run earlier. */
const LETTERS_PER_TOKEN = 3;
const ATTEMPTS = 2;
/** A part that keeps too few exercises is written once more. */
const PART_VERSIONS = 2;
const ROUNDS = 2;
/** About twice the largest answer of the real runs. The limit of a course reserves this much for each call. */
const MAX_TOKENS = { plan: 6000, part: 24_000, solve: 8000, rule: 8000, wrong: 6000 } as const satisfies Record<MakerStepKind, number>;

/** A small writer is asked for fewer exercises, and its window is small too. Whole thousands. */
export function maxTokensOf(kind: MakerStepKind, writer: ModelClass): number {
  if (kind !== 'part') return MAX_TOKENS[kind];
  return Math.ceil((MAX_TOKENS.part * EXERCISES_ASKED[writer].all) / EXERCISES_ASKED.capable.all / 1000) * 1000;
}

const TIER_OF = { plan: 'advanced', part: 'advanced', rule: 'advanced', solve: 'fast', wrong: 'fast' } as const satisfies Record<MakerStepKind, MakerTier>;

function readAnswer<Schema extends z.ZodType>(schema: Schema, text: string): z.infer<Schema> | null {
  try {
    // The stored file takes composed letters only.
    const read = schema.safeParse(JSON.parse(text.normalize('NFC')));
    return read.success ? read.data : null;
  } catch {
    return null;
  }
}

/** Keeps the calls that run at the same time inside the limit of the course. */
function createBudget(state: MakerState) {
  let reserved = 0;
  let waiting: (() => void)[] = [];
  return {
    /** False when the call could pass the limit even alone. */
    async reserve(worst: number): Promise<boolean> {
      // A free model, also in a run that has paid up to its limit before.
      if (worst === 0) return true;
      while (state.spentUsd + reserved + worst > state.limitUsd) {
        if (reserved === 0) return false;
        await new Promise<void>((resolve) => waiting.push(resolve));
      }
      reserved += worst;
      return true;
    },
    release(worst: number): void {
      reserved = Math.max(0, reserved - worst);
      const woken = waiting;
      waiting = [];
      for (const wake of woken) wake();
    },
  };
}

/** True for a step of the fast tier. */
function isFast(step: string): boolean {
  return /^(?:solve|wrong):/u.test(step);
}

/**
 * The port puts the schema into the words itself wherever no field carries it. That leaves a small model whose
 * provider holds it to the schema: it writes better JSON when it has read the schema too.
 */
function wordsFor(prompt: Prompt, { cls, info, schema }: { cls: ModelClass; info: NonNullable<ModelFacts['info']>; schema: AskRequest['json'] }): string {
  if (!WRITER_FORM[cls].schemaInPrompt || info.caps.schema !== 'strict' || info.priceFrom === 'free') return prompt.system;
  return `${prompt.system}\n\nThe answer has to fit this JSON schema:\n${JSON.stringify(schema?.schema)}`;
}

function keyOf(item: ItemDraft): string {
  return item.type === 'choose' ? item.answer : (item.answers[0] ?? '');
}

export function createRun(state: MakerState, ports: RunPorts, { isSavedOnly = false }: RunOptions = {}) {
  const budget = createBudget(state);
  const { wish } = state;
  const lastOf = new Map<number, PartProgress>();
  /** The first stop that is about the whole run. No new question starts after it. */
  let halted: MakerStop | null = null;

  /** Says that a stop is about the whole run, where it is. */
  function halt(stop: MakerStop): MakerStop {
    if (stop.isLost || !ONLY_THIS_PART.has(stop.problem)) halted ??= stop;
    return stop;
  }

  /** Asks one question, inside the limit. */
  async function attempt<Schema extends z.ZodType>({ step, kind, schema, prompt }: CallInput<Schema>) {
    if (isSavedOnly || ports.isStopped()) throw new MakerStop('stopped');
    if (halted !== null) throw halted;
    const ref = state.models[TIER_OF[kind]];
    const facts = await ports.about(ref);
    if (facts === null) throw halt(new MakerStop('not-connected', { at: ref }));
    const { info, cls, provider } = facts;
    if (info === null) throw halt(new MakerStop('model-not-found', { at: ref }));

    const json = jsonAskOf(step, schema);
    const words = prompt(cls);
    const system = wordsFor(words, { cls, info, schema: json });
    const maxTokens = maxTokensOf(kind, cls);
    const price = priceForLimit(info);
    const letters = system.length + words.user.length + JSON.stringify(json.schema).length;
    const worst = (letters / LETTERS_PER_TOKEN) * price.prompt + maxTokens * price.completion;
    if (!(await budget.reserve(worst))) throw new MakerStop('limit');
    try {
      // "Stop" may have come while this call waited for room under the limit, or another part may have failed.
      if (ports.isStopped()) throw new MakerStop('stopped');
      if (halted !== null) throw halted;
      const result = await ports.ask(ref, {
        purpose: step,
        system,
        messages: [{ role: 'user', content: words.user }],
        maxTokens,
        thinking: MAKER_THINKING[kind],
        langs: [state.wish.lang, state.wish.explainIn],
        json,
        // A tap in the tutor goes first when both use the model of this device.
        background: true,
      });
      const answer = makerAnswerOf(result, { price, reservedUsd: worst });
      state.spentUsd += answer.usd;
      ports.onSpent();
      return { answer, ref, writer: writerOf({ provider, model: ref.model }), isLost: !result.ok && result.mayHaveRun };
    } finally {
      budget.release(worst);
    }
  }

  async function call<Schema extends z.ZodType>(input: CallInput<Schema>): Promise<z.infer<Schema>> {
    const saved = state.answers[input.step];
    const known = saved === undefined ? null : readAnswer(input.schema, saved);
    if (known !== null) return known;

    let failed = new MakerStop('failed');
    for (let tries = 1; tries <= ATTEMPTS; tries += 1) {
      const { answer, ref, writer, isLost } = await attempt(input);
      const read = answer.ok ? readAnswer(input.schema, answer.text) : null;
      if (answer.ok && read !== null) {
        state.answers[input.step] = answer.text;
        state.writers[input.step] = writer;
      }
      // Also after a failed call: what it cost must not be forgotten.
      await ports.save(state);
      if (read !== null) return read;
      failed = new MakerStop(answer.ok ? 'unreadable' : answer.problem, { at: ref, isLost });
      const retryAfterMs = answer.ok ? 0 : answer.retryAfterMs;
      if (retryAfterMs === null) break;
      if (tries < ATTEMPTS) await ports.wait(retryAfterMs);
    }
    throw halt(failed);
  }

  async function plan(): Promise<PlanDraft> {
    const { size } = state;
    return withinSize(await call({ step: 'plan', kind: 'plan', schema: planDraft, prompt: (writer) => planPrompt(wish, { writer, size }) }), size);
  }

  /** One writing of one part, with its rounds of checks. null when too little of it is left. */
  async function writePart(course: PlanDraft, index: number, version: number): Promise<MadePart | null> {
    const name = `${index + 1}.${version}`;
    const { rewrite } = state;
    /** The id in the file. In the run an exercise is known by its place, such as "1.07". */
    const storedId = (place: string): string => newItemId(`${state.courseId}:${(rewrite?.course.version ?? 0) + 1}:${state.startedAt}:${version}:${place}`);
    let progress: PartProgress = { ...NOT_STARTED, step: 'writing' };
    const report = (next: Partial<PartProgress>): void => {
      progress = { ...progress, ...next };
      lastOf.set(index, progress);
      ports.onPart(index, progress);
    };
    report({});
    const steps = [`part:${name}`];
    const draft = await call({
      step: `part:${name}`,
      kind: 'part',
      schema: partDraft,
      prompt: (writer) => partPrompt({ wish, plan: course, index, writer, note: rewrite?.note }),
    });
    const mistakes = draft.mistakes.map((mistake) => mistakeId(mistake.id));
    const items = new Map<string, ItemDraft>(
      draft.items.map((item, place) => [`${index + 1}.${String(place + 1).padStart(2, '0')}`, withCleanIds(item)]),
    );
    const solved = new Set<string>();
    const changed = new Set<string>();
    /** Ruled "keep" although the second reader answered otherwise. */
    const keptAgainst = new Set<string>();
    /** The last answer of the second reader that did not agree, by the id of the exercise. */
    const given = new Map<string, string | null>();
    const changes = new Map<string, PartChange>();
    const tell = (step: PartStep): void =>
      report({ step, written: draft.items.length, solved: solved.size, changed: changed.size, leftOut: draft.items.length - items.size, changes: [...changes.values()] });

    /** Exercises that a reader has spoken against once, and closed ones that were spoken against again. */
    const contested = new Set<string>();
    const twice = new Set<string>();

    /** The named wrong answers that a third reader says people do say, by the id of the exercise. */
    async function readWrongAnswers(open: readonly string[]): Promise<Map<string, string[]>> {
      const tasks: WrongTask[] = open.flatMap((id) => {
        const item = items.get(id);
        if (item === undefined || item.wrong.length === 0 || formatFaults(item).length > 0) return [];
        // Without the options of a "choose": they would tell which answer the course holds to be right.
        const { options: _options, ...seen } = solverTask(id, item);
        return [{ ...seen, candidates: item.wrong.flatMap((entry) => expand(entry.answer, wish.lang)) }];
      });
      if (tasks.length === 0) return new Map();
      const step = `wrong:${name}`;
      const { said } = await call({ step, kind: 'wrong', schema: wrongCheckDraft, prompt: () => wrongCheckPrompt({ wish, tasks }) });
      steps.push(step);
      const hits = new Map<string, string[]>();
      for (const { id, answer, differs } of said) {
        const item = items.get(id);
        if (item === undefined || !open.includes(id)) continue;
        // Only what the course really calls a mistake: a reader may return another text.
        if (!isNamedWrong({ exercise: toExercise({ id, item, explainIn: wish.explainIn }), answers: [answer], lang: wish.lang })) continue;
        hits.set(id, [...(hits.get(id) ?? []), `a third reader says that people do say "${answer}": ${differs}`]);
      }
      return hits;
    }

    /** What code suspects, each exercise against the ones before it and the examples of the card. */
    function suspicions(open: readonly string[]): Map<string, string[]> {
      const taken = new Set(draft.rule.examples.map(({ target }) => normalise(target.replaceAll('|', ''), wish.lang)));
      const found = new Map<string, string[]>();
      for (const id of open) {
        const item = items.get(id);
        if (item === undefined || formatFaults(item).length > 0) continue;
        found.set(id, doubtsOf({ item, lang: wish.lang, taken }));
        taken.add(fullSentence(item, wish.lang));
      }
      return found;
    }

    /** Asks the second reader and returns what speaks against each exercise. */
    async function solve(open: readonly string[], round: number): Promise<Doubt[]> {
      tell('solving');
      const tasks = open.flatMap((id) => {
        const item = items.get(id);
        return item === undefined ? [] : [solverTask(id, item)];
      });
      const step = `solve:${name}.${round}`;
      // The first round also reads the wrong answers and looks for what code can suspect.
      const [solving, reading] = await Promise.allSettled([
        call({ step, kind: 'solve', schema: solverDraft, prompt: () => solverPrompt({ wish, tasks }) }),
        round === 1 ? readWrongAnswers(open) : Promise.resolve(new Map<string, string[]>()),
      ]);
      // Both have ended, so that no answer arrives after the run has said it stopped.
      if (solving.status === 'rejected') throw solving.reason;
      if (reading.status === 'rejected') throw reading.reason;
      const solutions = solving.value;
      steps.push(step);
      const suspected = round === 1 ? suspicions(open) : new Map<string, string[]>();
      return open.flatMap((id) => {
        const item = items.get(id);
        if (item === undefined) return [];
        const solution = solutions.solved.find((entry) => entry.id === id);
        const answers = solution?.answers ?? [];
        // The checker runs only on what the file takes, which bounds its work.
        const isStorable = formatFaults(item).length === 0;
        const checked = { exercise: toExercise({ id, item, explainIn: wish.explainIn }), answers, lang: wish.lang };
        // In a closed exercise every answer that would count as a miss is a hole in the key, not only the first.
        const isClosed = item.type === 'gap' || item.type === 'choose';
        const unlisted = isStorable && isClosed ? answers.filter((answer) => isPlainMiss({ exercise: checked.exercise, answer, lang: wish.lang })) : [];
        const agrees = isStorable && isSolved(checked) && !isNamedWrong(checked) && unlisted.length === 0;
        const third = reading.value.get(id) ?? [];
        if (agrees && third.length === 0) solved.add(id);
        if (!agrees || third.length > 0) {
          if (contested.has(id) && isClosed) twice.add(id);
          contested.add(id);
        }
        const found = itemFaults({ id, item, wish, mistakes });
        if (!agrees) {
          given.set(id, answers[0] ?? null);
          found.push(`the second reader answered: ${answers.join(' / ') || 'nothing'}`);
        }
        if (solution?.remark) found.push(`the second reader says: ${solution.remark}`);
        found.push(...third, ...(suspected.get(id) ?? []));
        return found.length === 0 ? [] : [{ id, item, found: found.join('. ') }];
      });
    }

    const note = (id: string, item: ItemDraft, reason: string | null, isLeftOut: boolean): void => {
      changes.set(id, { given: given.get(id) ?? null, key: keyOf(item), reason, isLeftOut });
    };

    let open = [...items.keys()];
    for (let round = 1; round <= ROUNDS && open.length > 0; round += 1) {
      const found = await solve(open, round);
      // A closed exercise that is contested a second time goes, without a second ruling.
      for (const { id, item } of found.filter((doubt) => twice.has(doubt.id))) {
        note(id, item, null, true);
        items.delete(id);
        changed.delete(id);
        solved.delete(id);
      }
      const doubts = found.filter((doubt) => !twice.has(doubt.id));
      open = [];
      if (doubts.length === 0) break;

      tell('ruling');
      const step = `rule:${name}.${round}`;
      const { rulings } = await call({ step, kind: 'rule', schema: rulingDraft, prompt: () => rulingPrompt({ wish, part: draft, doubts }) });
      steps.push(step);
      for (const { id, item } of doubts) {
        const ruling = rulings.find((entry) => entry.id === id);
        if (ruling?.ruling === 'keep') {
          if (!solved.has(id)) keptAgainst.add(id);
          continue;
        }
        solved.delete(id);
        const replacement = ruling?.ruling === 'replace' ? ruling.item : null;
        note(id, item, ruling?.because || null, replacement === null);
        if (replacement === null) {
          items.delete(id);
          changed.delete(id);
          continue;
        }
        items.set(id, withCleanIds(replacement));
        changed.add(id);
        open.push(id);
      }
    }

    // What the last round wrote anew has not been solved yet. Nothing goes into a course unsolved after a doubt.
    if (open.length > 0) {
      for (const { id, item } of await solve(open, ROUNDS + 1)) {
        note(id, item, null, true);
        items.delete(id);
        changed.delete(id);
        solved.delete(id);
      }
    }

    const kept: OwnItem[] = [];
    for (const [id, item] of items) {
      if (itemFaults({ id, item, wish, mistakes }).length === 0) kept.push(toOwnItem(storedId(id), item));
      else {
        note(id, item, null, true);
        items.delete(id);
        changed.delete(id);
        solved.delete(id);
      }
    }
    tell('solving');
    if (kept.length < ITEMS_PER_PART.min) return null;
    const planned = course.parts[index];
    const part = toOwnPart({ number: index + 1, title: planned?.title ?? '', goal: planned?.goal ?? '', draft, items: kept });
    if (part === null) return null;
    const modelsOf = (kind: (step: string) => boolean): Writer[] =>
      steps.filter(kind).flatMap((step) => (state.writers[step] === undefined ? [] : [state.writers[step]]));
    const stored = new Set(part.items.map((item) => item.id));
    const inPart = (places: ReadonlySet<string>): number => [...places].filter((place) => items.has(place) && stored.has(storedId(place))).length;
    const made = {
      index,
      part,
      solvedBlind: inPart(solved),
      changed: inPart(changed),
      keptAgainst: inPart(keptAgainst),
      dialogue: toOwnDialogue(draft.dialogue),
      dropped: draft.items.length - part.items.length,
      advanced: modelsOf((step) => !isFast(step)),
      fast: modelsOf(isFast),
    };
    report({ step: 'done', solved: made.solvedBlind, changed: made.changed, leftOut: made.dropped });
    return made;
  }

  async function makePart(course: PlanDraft, index: number): Promise<MadePart> {
    try {
      for (let version = 1; version <= PART_VERSIONS; version += 1) {
        const made = await writePart(course, index, version);
        if (made !== null) return made;
      }
      if (!state.failedParts.includes(index)) {
        state.failedParts.push(index);
        if (!isSavedOnly) await ports.save(state);
      }
      throw new MakerStop('part-failed');
    } catch (cause) {
      // Read from saved answers, a part that was not finished is only waiting.
      const isWaiting = isSavedOnly && !state.failedParts.includes(index);
      ports.onPart(index, { ...(lastOf.get(index) ?? NOT_STARTED), step: isWaiting ? 'waiting' : 'failed' });
      throw cause;
    }
  }

  async function makeParts(course: PlanDraft) {
    const all = course.parts.map((_part, index) => index);
    const rewritten = state.rewrite === null ? null : state.rewrite.course.parts.findIndex((part) => part.id === state.rewrite?.partId);
    const works = (rewritten === null ? all : [rewritten]).map((index) => () => makePart(course, index));
    return settleAll(works, { atOnce: await partsAtOnce() });
  }

  async function partsAtOnce(): Promise<number> {
    if (isSavedOnly) return OWN_COURSE_PARTS;
    const facts = await ports.about(state.models.advanced);
    // Without its connection every part stops at its first question.
    return facts === null ? 1 : WRITER_FORM[facts.cls].partsAtOnce;
  }

  function assemble(course: PlanDraft, made: readonly MadePart[]): OwnCourse {
    const total = (count: 'solvedBlind' | 'changed' | 'dropped' | 'keptAgainst'): number => made.reduce((sum, result) => sum + result[count], 0);
    const [first] = made;
    const { rewrite } = state;
    const planner = state.writers.plan === undefined ? [] : [state.writers.plan];
    const advanced = joinWriters([...planner, ...made.flatMap((result) => result.advanced)]);
    if (advanced === null) throw new Error('A made part names nobody who wrote it.');
    const built =
      rewrite !== null && first !== undefined
        ? withNewPart(rewrite.course, first.index, first)
        : buildCourse({
            courseId: state.courseId,
            day: state.day,
            wish,
            head: course,
            parts: made.map((result): OwnPart => result.part),
            dialogue: made.findLast((result) => result.dialogue !== null)?.dialogue ?? null,
            madeBy: {
              how: 'run',
              advanced,
              fast: joinWriters(made.flatMap((result) => result.fast)),
              promptVersion: PROMPT_VERSION,
            },
            checked: {
              solvedBlind: total('solvedBlind'),
              changed: total('changed'),
              dropped: total('dropped'),
              checks: ['code', 'solved', 'wrong-answers'],
              keptAgainst: total('keptAgainst'),
            },
          });
    if (built === null) throw new MakerStop('unreadable');
    return built;
  }

  async function coursePlan(): Promise<PlanDraft> {
    const course = await plan();
    if (course.answer !== 'course') throw new MakerStop('refused');
    return course;
  }

  /** All parts, then the course. Throws what stopped the run, else the MakerStop of the first part that failed. */
  async function make(): Promise<OwnCourse> {
    const course = await coursePlan();
    const ended = await makeParts(course);
    const causes = ended.flatMap((result) => (result.status === 'rejected' ? [result.reason] : []));
    const isOnlyThePart = (cause: Error): boolean => cause instanceof MakerStop && cause.problem === 'part-failed';
    if (causes.length > 0) throw causes.find((cause) => !isOnlyThePart(cause)) ?? causes[0];
    return assemble(course, ended.flatMap((result) => (result.status === 'fulfilled' ? [result.value] : [])));
  }

  /** The course of the parts that the saved answers make whole. Also tells the progress of every part. */
  async function ready(): Promise<OwnCourse> {
    const course = await coursePlan();
    const made = (await makeParts(course)).flatMap((result) => (result.status === 'fulfilled' ? [result.value] : []));
    if (made.length === 0) throw new MakerStop('part-failed');
    return assemble(course, made);
  }

  return { plan, make, ready };
}

/** The plan with as many parts as the learner asked for: a model may plan more. */
export function withinSize(plan: PlanDraft, size: MakerSize): PlanDraft {
  return { ...plan, parts: plan.parts.slice(0, size === 'lesson' ? 1 : OWN_COURSE_PARTS) };
}

/** Like `Promise.allSettled`: every work ends before this does, so that no answer arrives after the run has said it stopped. */
async function settleAll<Value>(works: readonly (() => Promise<Value>)[], { atOnce }: { atOnce: number }): Promise<PromiseSettledResult<Value>[]> {
  const results: PromiseSettledResult<Value>[] = [];
  const waiting = works.entries();
  const workOn = async (): Promise<void> => {
    // All of them take from the same row.
    for (const [index, work] of waiting) {
      const [result] = await Promise.allSettled([work()]);
      results[index] = result;
    }
  };
  await Promise.all(Array.from({ length: atOnce }, workOn));
  return results;
}

/** Drops the answers of the parts that failed, so that "try again" writes them anew. What they cost stays counted. */
export function forgetFailedParts(state: MakerState): void {
  const names = new Set(state.failedParts.map((index) => String(index + 1)));
  state.failedParts = [];
  state.answers = Object.fromEntries(
    Object.entries(state.answers).filter(([step]) => !names.has(/^(?:part|solve|wrong|rule):(\d+)\./u.exec(step)?.[1] ?? '')),
  );
}
