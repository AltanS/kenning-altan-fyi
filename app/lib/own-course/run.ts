/**
 * The run of one course as a state machine. Network, store and clock come in from outside.
 *
 * THE STATE IS THE LIST OF ANSWERS. Every answer of a model is saved under the name of its step, and the run
 * reads a saved answer instead of asking again. So going on after a closed tab is the same code as the first
 * time, and it pays nothing twice.
 */
import { z } from 'zod';

import { priceForLimit, type AskResult, type JsonAsk, type ModelRef, type Thinking } from '#app/lib/ai/model/port';
import { systemWithSchema } from '#app/lib/ai/model/schema';
import type { ModelClass } from '#app/lib/ai/tutor/ask-table';
import { EXPLAIN_LANGS, LANGS } from '#app/lib/lang';
import { expand } from '#app/lib/tutor/check/expand';
import { normalise } from '#app/lib/tutor/check/normalise';
import { buildCourse, cleanItem, formatFaults, itemFaults, mistakeId, newItemId, toOwnDialogue, toOwnItem, toOwnPart } from './assemble';
import { doubtsOf, fullSentence, isNamedWrong, isPlainMiss, isSolved, toExercise } from './check';
import { jsonAskOf, partDraft, planAnswer, readingDraft, rulingDraft, solverDraft, wrongCheckDraft, type ItemDraft, type PartDraft, type PlanDraft, type ReadingDraft, type RulingDraft } from './draft';
import { formCheck, namesIn } from './forms/form-check';
import type { KnownWord } from './forms/known-words';
import type { FormDoubt } from './forms/turkish';
import { CHECKS, ITEMS_PER_PART, LEVELS, OWN_COURSE_PARTS, ownCourseSchema, ownTextSchema, writerSchema, type OwnCheck, type OwnCourse, type OwnItem, type OwnPart, type Writer } from './format';
import { askWayOf, MAKER_THINKING, makerAnswerOf, WRITER_FORM, type AskWay, type MakerAnswer, type MakerStepKind } from './maker-port';
import { refName, type MakerPort, type ModelFacts } from './model-facts';
import type { RunProblem } from './problem';
import { partPrompt, planPrompt, PROMPT_VERSION, readingPrompt, rulingPrompt, solverPrompt, solverTask, wrongCheckPrompt, type Doubt, type Prompt, type WrongTask } from './prompts';
import { findingsOf, linesOf, NOTHING_FOUND, readItemOf, withTexts, type Findings, type ReadLine, type TextDoubt } from './reading';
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
  /** How often a model was cut at a kind of step, by `cutName`. The next question of that kind is put in another way. */
  cuts: z.record(z.string(), z.number()).default({}),
  /** Checks that could not be finished, by the name of their step. They are not asked for again, because that is paid too. */
  openChecks: z.array(z.string()).default([]),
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
  /** A text of the rule card or the dialogue and not an exercise: `key` is how it was, `given` how it is now. */
  isText: boolean;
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
  /** The part holds exercises whose check did not finish. */
  isUnfinished: boolean;
}

export const NOT_STARTED: PartProgress = { step: 'waiting', written: 0, solved: 0, changed: 0, leftOut: 0, changes: [], isUnfinished: false };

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
/** The model can be reached and does not get through this one question. A check that ends so does not cost the text that it is about. */
const NO_WAY_THROUGH: ReadonlySet<RunProblem> = new Set<RunProblem>(['refused', 'cut-off', 'unreadable', 'too-long']);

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
const TIER_OF = { plan: 'advanced', part: 'advanced', rule: 'advanced', solve: 'fast', wrong: 'fast', read: 'fast' } as const satisfies Record<MakerStepKind, MakerTier>;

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

function cutName(kind: MakerStepKind, ref: ModelRef): string {
  return `${kind} ${refName(ref)}`;
}

/** How the run asks its next question of this kind. */
export function nextWay(kind: MakerStepKind, { state, facts }: { state: MakerState; facts: Pick<ModelFacts, 'cls'> & { info: NonNullable<ModelFacts['info']> } }): AskWay {
  return askWayOf(kind, { cls: facts.cls, caps: facts.info.caps, cuts: state.cuts[cutName(kind, state.models[TIER_OF[kind]])] ?? 0 });
}

/** What code suspects in the texts of one round, by the text. */
const formDoubtsSchema = z.record(z.string(), z.array(z.strictObject({ word: z.string(), right: z.string() })));

type Solution = z.infer<typeof solverDraft>['solved'][number];
/** What was found against exercises, by their id: nothing. */
const NO_HITS: ReadonlyMap<string, string[]> = new Map();

/** True for a step of the fast tier. */
function isFast(step: string): boolean {
  return /^(?:solve|wrong|read):/u.test(step);
}

/** The provider would not take the question as it was put. Nothing was worked on, so nothing was paid. */
function isRefusedUnread(result: AskResult): boolean {
  return !result.ok && result.problem === 'failed' && !result.mayHaveRun && !result.usage.usd;
}

/** What is wrong with an answer that the run cannot read. */
function problemOfAnswer(answer: MakerAnswer): RunProblem {
  if (!answer.ok) return answer.problem;
  return answer.isCut ? 'cut-off' : 'unreadable';
}

/**
 * Many providers hold a model to the schema and never show it to the model. It then fills fields that it cannot name:
 * asked for a plan, open models said "refuse" and wrote the whole plan under it. So the schema always stands in
 * the words too. The port adds it by itself for a server at home and wherever no field carries the schema.
 */
function systemFor(prompt: Prompt, { info, json }: { info: NonNullable<ModelFacts['info']>; json: JsonAsk }): string {
  const isAddedByPort = info.caps.schema !== 'strict' || info.priceFrom === 'free';
  return isAddedByPort ? prompt.system : systemWithSchema(prompt.system, json);
}

/** The exercises that somebody solved are counted, so one part is enough for "solved". Of every other check a course says one thing, so it needs all parts. */
function checksOf(made: readonly MadePart[]): OwnCheck[] {
  return CHECKS.filter((name) => {
    const ran = ({ checks }: MadePart): boolean => checks.includes(name);
    return name === 'solved' ? made.some(ran) : made.every(ran);
  });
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

  /** Models that refused to think less, by `refName`. A list can name a value that the model does not take. */
  const fixedThinkers = new Set<string>();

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
    const system = systemFor(words, { info, json });
    const cutsBefore = state.cuts[cutName(kind, ref)] ?? 0;
    const { thinking, maxTokens } = nextWay(kind, { state, facts: { cls, info } });
    const price = priceForLimit(info);
    const letters = system.length + words.user.length + JSON.stringify(json.schema).length;
    const worst = (letters / LETTERS_PER_TOKEN) * price.prompt + maxTokens * price.completion;
    if (!(await budget.reserve(worst))) throw new MakerStop('limit');
    try {
      // "Stop" may have come while this call waited for room under the limit, or another part may have failed.
      if (ports.isStopped()) throw new MakerStop('stopped');
      if (halted !== null) throw halted;
      const askWith = (thought: Thinking): Promise<AskResult> =>
        ports.ask(ref, {
          purpose: step,
          system,
          messages: [{ role: 'user', content: words.user }],
          maxTokens,
          thinking: thought,
          langs: [state.wish.lang, state.wish.explainIn],
          json,
          // A tap in the tutor goes first when both use the model of this device.
          background: true,
        });
      const usual = MAKER_THINKING[kind];
      const isLighter = thinking !== usual && !fixedThinkers.has(refName(ref));
      const first = await askWith(isLighter ? thinking : usual);
      const isRefusedWay = isLighter && isRefusedUnread(first);
      if (isRefusedWay) fixedThinkers.add(refName(ref));
      const result = isRefusedWay ? await askWith(usual) : first;
      const answer = makerAnswerOf(result, { price, reservedUsd: worst });
      state.spentUsd += answer.usd;
      ports.onSpent();
      return { answer, ref, cutsBefore, writer: writerOf({ provider, model: ref.model }), isLost: !result.ok && result.mayHaveRun };
    } finally {
      budget.release(worst);
    }
  }

  /** From the way that was cut, and not one more than the last: two parts can be cut at the same time in the same way. */
  function countCut(kind: MakerStepKind, { ref, cutsBefore }: { ref: ModelRef; cutsBefore: number }): void {
    const name = cutName(kind, ref);
    state.cuts[name] = Math.max(state.cuts[name] ?? 0, cutsBefore + 1);
  }

  async function call<Schema extends z.ZodType>(input: CallInput<Schema>): Promise<z.infer<Schema>> {
    const saved = state.answers[input.step];
    const known = saved === undefined ? null : readAnswer(input.schema, saved);
    if (known !== null) return known;

    let failed = new MakerStop('failed');
    for (let tries = 1; tries <= ATTEMPTS; tries += 1) {
      const { answer, ref, cutsBefore, writer, isLost } = await attempt(input);
      const read = answer.ok ? readAnswer(input.schema, answer.text) : null;
      if (answer.ok && read !== null) {
        state.answers[input.step] = answer.text;
        state.writers[input.step] = writer;
      }
      const problem = problemOfAnswer(answer);
      if (read === null && problem === 'cut-off') countCut(input.kind, { ref, cutsBefore });
      // Also after a failed call: what it cost must not be forgotten.
      await ports.save(state);
      if (read !== null) return read;
      failed = new MakerStop(problem, { at: ref, isLost });
      const retryAfterMs = answer.ok ? 0 : answer.retryAfterMs;
      if (retryAfterMs === null) break;
      if (tries < ATTEMPTS) await ports.wait(retryAfterMs);
    }
    throw halt(failed);
  }

  /** Asks for a check of a text that is there. null: this check cannot be finished, now or later. */
  async function check<Schema extends z.ZodType>(input: CallInput<Schema>): Promise<z.infer<Schema> | null> {
    if (state.openChecks.includes(input.step)) return null;
    try {
      return await call(input);
    } catch (cause) {
      if (!(cause instanceof MakerStop) || cause.isLost || !NO_WAY_THROUGH.has(cause.problem)) throw cause;
      state.openChecks.push(input.step);
      await ports.save(state);
      return null;
    }
  }

  let listed: Promise<KnownWord[]> | null = null;

  /** The word list, asked for once. Without it code knows the words of the part and no others. */
  function wordList(): Promise<KnownWord[]> {
    listed ??= ports.words(wish.lang).then((words) => words ?? []);
    return listed;
  }

  /**
   * What code suspects in these lines, by their text. It is kept like an answer: the word list can come to the device in
   * the middle of a run, and a run that is read again must find the same.
   */
  async function suspectedForms({ step, lines, part }: { step: string; lines: readonly ReadLine[]; part: PartDraft }): Promise<ReadonlyMap<string, FormDoubt[]>> {
    const saved = state.answers[step];
    const known = saved === undefined ? null : readAnswer(formDoubtsSchema, saved);
    if (known !== null) return new Map(Object.entries(known));
    if (isSavedOnly) throw new MakerStop('stopped');
    const { examples, mixUp, table } = part.rule;
    const doubtsIn = formCheck({
      names: namesIn(JSON.stringify(part)),
      lang: wish.lang,
      listed: await wordList(),
      lemmas: [...part.items.map((item) => ('hint' in item ? (item.hint ?? '') : '')), ...part.words.map(({ word }) => word)],
      barred: [...examples.map(({ target }) => target), mixUp?.one.target ?? '', mixUp?.other.target ?? '', ...(table?.rows ?? []).flat(), ...(part.dialogue?.lines ?? []).map(({ text }) => text)],
    });
    const found = new Map(lines.map(({ text }) => [text, doubtsIn(text)] as const).filter(([, doubts]) => doubts.length > 0));
    state.answers[step] = JSON.stringify(Object.fromEntries(found));
    await ports.save(state);
    return found;
  }

  async function plan(): Promise<PlanDraft> {
    const { size } = state;
    return withinSize(await call({ step: 'plan', kind: 'plan', schema: planAnswer, prompt: (writer) => planPrompt(wish, { writer, size }) }), size);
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
      draft.items.map((item, place) => [`${index + 1}.${String(place + 1).padStart(2, '0')}`, cleanItem(item)]),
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
    /** An exercise is in the part although its check did not finish. */
    let isUnfinished = false;
    const checks: OwnCheck[] = ['code'];

    const note = (id: string, item: ItemDraft, reason: string | null, isLeftOut: boolean): void => {
      changes.set(id, { given: given.get(id) ?? null, key: keyOf(item), reason, isLeftOut, isText: false });
    };

    function leaveOut(id: string, reason: string | null): void {
      const item = items.get(id);
      if (item === undefined) return;
      note(id, item, reason, true);
      items.delete(id);
      changed.delete(id);
      solved.delete(id);
    }

    const codeFaults = (id: string, item: ItemDraft): string[] => itemFaults({ id, item, wish, mistakes });

    /**
     * For doubts that nobody ruled on, and exercises written anew that nobody solved. They go, as after a finished
     * check, but only while the part stays long enough. The others stay and the part says so.
     */
    function leaveOpen(ids: readonly string[]): void {
      const sound = new Set([...items].filter(([id, item]) => codeFaults(id, item).length === 0).map(([id]) => id));
      const spare = Math.max(0, sound.size - ITEMS_PER_PART.min);
      // What the second reader spoke against goes before what only code suspects.
      const weakest = ids.filter((id) => sound.has(id)).toSorted((a, b) => Number(contested.has(b)) - Number(contested.has(a)));
      for (const id of weakest.slice(0, spare)) leaveOut(id, null);
      isUnfinished ||= weakest.length > spare;
    }

    /** What stands on the card and in the dialogue, by the text that the writer wrote, where a ruling put it right. */
    const ruledTexts = new Map<string, string>();

    /** The lines that a reader marks. Without an answer of the reader, none, and the part says so. */
    async function markedLines(lines: readonly ReadLine[]): Promise<ReadingDraft['wrong']> {
      const step = `read:${name}`;
      const reading = await check({ step, kind: 'read', schema: readingDraft, prompt: () => readingPrompt({ wish, lines }) });
      isUnfinished ||= reading === null;
      if (reading === null) return [];
      steps.push(step);
      checks.push('read');
      return reading.wrong;
    }

    /** What code and a reader find in the texts that no solving reads. The card is read once, and what is written anew only by code. */
    async function readTexts(open: readonly string[], round: number): Promise<Findings> {
      const sound = open.flatMap((id) => {
        const item = items.get(id);
        // An answer that the file refuses can stand for thousands of sentences.
        return item === undefined || formatFaults(item).length > 0 ? [] : [readItemOf(id, item)];
      });
      const lines = linesOf({ card: round === 1 ? draft : null, items: sound, lang: wish.lang });
      const forms = await suspectedForms({ step: `code:${name}.${round}`, lines, part: draft });
      return findingsOf({ lines, forms, marked: round === 1 ? await markedLines(lines) : [] });
    }

    /** Puts the texts of the card and the dialogue right, as they were ruled. */
    function applyTexts(texts: readonly TextDoubt[], ruled: RulingDraft['texts']): void {
      for (const { n, text } of texts) {
        const ruling = ruled.find((entry) => entry.n === n);
        const right = ruling?.right?.trim() ?? null;
        // Not ruled on, or with a text that the file refuses: what was found against it still stands.
        const isOpen = ruling === undefined || (right !== null && !ownTextSchema.safeParse(right).success);
        isUnfinished ||= isOpen;
        if (isOpen || right === null || right === text) continue;
        ruledTexts.set(text, right);
        changes.set(`text ${n}`, { given: right.replaceAll('|', ''), key: text.replaceAll('|', ''), reason: ruling.because, isLeftOut: false, isText: true });
      }
    }

    /** The named wrong answers that a third reader says people do say, by the id of the exercise. */
    async function readWrongAnswers(open: readonly string[]): Promise<ReadonlyMap<string, string[]>> {
      const tasks: WrongTask[] = open.flatMap((id) => {
        const item = items.get(id);
        if (item === undefined || item.wrong.length === 0 || formatFaults(item).length > 0) return [];
        // Without the options of a "choose": they would tell which answer the course holds to be right.
        const { options: _options, ...seen } = solverTask(id, item);
        return [{ ...seen, candidates: item.wrong.flatMap((entry) => expand(entry.answer, wish.lang)) }];
      });
      if (tasks.length === 0) {
        checks.push('wrong-answers');
        return new Map();
      }
      const step = `wrong:${name}`;
      const reading = await check({ step, kind: 'wrong', schema: wrongCheckDraft, prompt: () => wrongCheckPrompt({ wish, tasks }) });
      if (reading === null) return new Map();
      steps.push(step);
      checks.push('wrong-answers');
      const hits = new Map<string, string[]>();
      for (const { id, answer, differs, isStandard } of reading.said) {
        const item = items.get(id);
        if (item === undefined || !open.includes(id)) continue;
        // Only what the course really calls a mistake: a reader may return another text.
        if (!isNamedWrong({ exercise: toExercise({ id, item, explainIn: wish.explainIn }), answers: [answer], lang: wish.lang })) continue;
        hits.set(id, [...(hits.get(id) ?? []), `a third reader says that people do say "${answer}"${isStandard ? '' : ', and that no grammar of the standard has it'}: ${differs}`]);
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

    /** What the second reader says against one exercise, and it keeps who was solved and who was contested. */
    function hear({ id, item, solution, third }: { id: string; item: ItemDraft; solution: Solution | undefined; third: readonly string[] }): string[] {
      const answers = solution?.answers ?? [];
      // The checker runs only on what the file takes, which bounds its work.
      const isStorable = formatFaults(item).length === 0;
      const checked = { exercise: toExercise({ id, item, explainIn: wish.explainIn }), answers, lang: wish.lang };
      // In a closed exercise every answer that would count as a miss is a hole in the key, not only the first.
      const isClosed = item.type === 'gap' || item.type === 'choose';
      const unlisted = isStorable && isClosed ? answers.filter((answer) => isPlainMiss({ exercise: checked.exercise, answer, lang: wish.lang })) : [];
      const agrees = isStorable && isSolved(checked) && !isNamedWrong(checked) && unlisted.length === 0;
      if (agrees && third.length === 0) solved.add(id);
      if (!agrees || third.length > 0) {
        if (contested.has(id) && isClosed) twice.add(id);
        contested.add(id);
      }
      // The answer that the key does not have, and not the right one before it.
      if (!agrees) given.set(id, unlisted[0] ?? answers[0] ?? null);
      return [agrees ? '' : `the second reader answered: ${answers.join(' / ') || 'nothing'}`, solution?.remark ? `the second reader says: ${solution.remark}` : ''].filter((line) => line !== '');
    }

    /** Asks the second reader and returns what speaks against each exercise. Without its answer, what code and the third reader found. */
    async function solve(open: readonly string[], round: number): Promise<{ doubts: Doubt[]; texts: TextDoubt[]; isSolvedBlind: boolean }> {
      tell('solving');
      const tasks = open.flatMap((id) => {
        const item = items.get(id);
        return item === undefined ? [] : [solverTask(id, item)];
      });
      const step = `solve:${name}.${round}`;
      // The first round also reads the wrong answers and every other text, and looks for what code can suspect.
      const [solving, reading, texts] = await Promise.allSettled([
        check({ step, kind: 'solve', schema: solverDraft, prompt: () => solverPrompt({ wish, tasks }) }),
        round === 1 ? readWrongAnswers(open) : NO_HITS,
        readTexts(open, round),
      ]);
      // Both have ended, so that no answer arrives after the run has said it stopped.
      if (solving.status === 'rejected') throw solving.reason;
      if (reading.status === 'rejected') throw reading.reason;
      if (texts.status === 'rejected') throw texts.reason;
      // Nobody rules after the last round. A form that is only suspected does not take an exercise out, so the part says it.
      isUnfinished ||= round > ROUNDS && texts.value.items.size > 0;
      const read = round > ROUNDS ? NOTHING_FOUND : texts.value;
      const solutions = solving.value;
      if (solutions !== null) {
        steps.push(step);
        checks.push('solved');
      }
      const suspected = round === 1 ? suspicions(open) : NO_HITS;
      const doubts = open.flatMap((id) => {
        const item = items.get(id);
        if (item === undefined) return [];
        const third = reading.value.get(id) ?? [];
        // With an answer of the second reader, `hear` counts this.
        if (solutions === null && third.length > 0) contested.add(id);
        const heard = solutions === null ? [] : hear({ id, item, solution: solutions.solved.find((entry) => entry.id === id), third });
        const found = [...codeFaults(id, item), ...heard, ...third, ...(read.items.get(id) ?? []), ...(suspected.get(id) ?? [])];
        return found.length === 0 ? [] : [{ id, item, found: found.join('. ') }];
      });
      return { doubts, texts: read.texts, isSolvedBlind: solutions !== null };
    }

    let open = [...items.keys()];
    for (let round = 1; round <= ROUNDS && open.length > 0; round += 1) {
      const { doubts: found, texts, isSolvedBlind } = await solve(open, round);
      if (!isSolvedBlind && round > 1) {
        leaveOpen(open);
        open = [];
        break;
      }
      isUnfinished ||= !isSolvedBlind;
      // A closed exercise that is contested a second time goes, without a second ruling.
      for (const { id } of found.filter((doubt) => twice.has(doubt.id))) leaveOut(id, null);
      const doubts = found.filter((doubt) => !twice.has(doubt.id));
      open = [];
      if (doubts.length === 0 && texts.length === 0) break;

      tell('ruling');
      const step = `rule:${name}.${round}`;
      const ruled = await check({ step, kind: 'rule', schema: rulingDraft, prompt: () => rulingPrompt({ wish, part: draft, doubts, texts }) });
      if (ruled === null) {
        isUnfinished ||= texts.length > 0;
        leaveOpen(doubts.map(({ id }) => id));
        break;
      }
      steps.push(step);
      applyTexts(texts, ruled.texts);
      for (const { id, item } of doubts) {
        const ruling = ruled.rulings.find((entry) => entry.id === id);
        if (ruling?.ruling === 'keep') {
          if (contested.has(id) && !solved.has(id)) keptAgainst.add(id);
          continue;
        }
        solved.delete(id);
        const because = ruling?.because || null;
        const replacement = ruling?.ruling === 'replace' ? ruling.item : null;
        if (replacement === null) {
          leaveOut(id, because);
          continue;
        }
        note(id, item, because, false);
        items.set(id, cleanItem(replacement));
        changed.add(id);
        open.push(id);
      }
    }

    // What the last round wrote anew has not been solved yet. Nothing goes into a course unsolved after a doubt.
    if (open.length > 0) {
      const { doubts, isSolvedBlind } = await solve(open, ROUNDS + 1);
      for (const { id } of doubts) leaveOut(id, null);
      if (!isSolvedBlind) leaveOpen(open);
    }

    const kept: OwnItem[] = [];
    for (const [id, item] of items) {
      if (codeFaults(id, item).length > 0) {
        leaveOut(id, null);
        continue;
      }
      kept.push(toOwnItem(storedId(id), item));
    }
    tell('solving');
    if (kept.length < ITEMS_PER_PART.min) return null;
    const planned = course.parts[index];
    const ruled = withTexts(draft, ruledTexts);
    const part = toOwnPart({ number: index + 1, title: planned?.title ?? '', goal: planned?.goal ?? '', draft: ruled, items: kept });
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
      dialogue: toOwnDialogue(ruled.dialogue),
      dropped: draft.items.length - part.items.length,
      advanced: modelsOf((step) => !isFast(step)),
      fast: modelsOf(isFast),
      checks: [...new Set(checks)],
      isUnfinished,
    };
    report({ step: 'done', solved: made.solvedBlind, changed: made.changed, leftOut: made.dropped, isUnfinished });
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
              checks: checksOf(made),
              keptAgainst: total('keptAgainst'),
              unfinished: made.filter(({ isUnfinished }) => isUnfinished).map(({ part }) => part.id),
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
  const isOfOthers = (step: string): boolean => !names.has(/^(?:part|solve|wrong|read|code|rule):(\d+)\./u.exec(step)?.[1] ?? '');
  state.failedParts = [];
  state.answers = Object.fromEntries(Object.entries(state.answers).filter(([step]) => isOfOthers(step)));
  state.openChecks = state.openChecks.filter(isOfOthers);
}
