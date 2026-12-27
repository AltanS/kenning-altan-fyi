/**
 * F4 CONTRACT 3 of 7.
 * Owner after the fan-out: TUTOR. The bench (scripts/tutor-bench) reads the same file.
 *
 * THE WAY OF ASKING IS DATA. A model has a class, a move of the tutor has one AskStyle per class, and a family of
 * models may differ in single fields. A result of the bench changes a row here and no code.
 *
 * TEST RESULTS ARE INFORMATION (ruling R4). Until F4 a failed test meant "no control".
 * A result gives one honest line under the model and takes nothing away: every class gets every move (ruling L4-1).
 *
 * Base: app/lib/ai/features/talk/prompt.ts (way 'guided', TALK_LIMITS), scripts/tutor-bench/plain-talk.ts
 * (way 'plain', PLAIN_LIMITS), docs/ai-models.md (the limits), and the interim numbers of the talk bench of
 * 2026-12-27 (bench/tutor/tally.tsv, whole talks, mean of two blind judges, wrong % / odd %):
 *   claude-sonnet-5.6   A 5.7 / 21.2   B 2.9 / 12.6      -> 'capable': way B
 *   gemini-3.8-flash    A 2.1 / 30.6   B 8.8 / 11.7      -> 'middle': way B halves the odd lines and adds
 *   gemma-4-31b         A 3.5 / 26.3   B 7.2 / 13.3         wrong ones. B with the facts of the card said again
 *   mistral-5-flash     A 7.3 / 24.2   B 6.3 / 16.2         is tested next (factsAgain).
 *   qwen3.8-27b         A 2.9 / 32.3   B 7.6 / 17.4
 *   ministral, qwen 9b  A 10 to 17 wrong, B 29 to 38     -> 'small': way A and its guards
 * E4B and Gemma 4 12B in the browser are still running. They start as 'small'.
 */
import type { GuardFailure } from '#app/lib/ai/contracts';
import type { Lang } from '#app/lib/lang';
import type { Place, ProviderId, Thinking } from '#app/lib/ai/model/port';

// ───────────────────────── classes and moves ─────────────────────────

/**
 * 'small': a model of the size that runs in a browser or beside one (Gemma 4 E2B, E4B, 12B, the built-in ones,
 * open models up to about 14B). It needs code to lead a talk.
 * 'middle': a model that follows a long instruction and a JSON schema, and still loses facts of a card in a long
 * talk: the fast cloud models and the open ones from about 26B. Every cloud model that we have not measured.
 * 'capable': a model that led whole talks better alone than with our guards. Today: Claude Sonnet and Opus.
 * 'middle' and 'capable' differ only in the rows of a talk.
 */
export type ModelClass = 'small' | 'middle' | 'capable';
export const MODEL_CLASSES: readonly ModelClass[] = ['small', 'middle', 'capable'];

/** Everything the tutor asks a model for. One prompt builder and one guard list each (design/F4 4.4). */
export const TUTOR_MOVES = [
  /** The partner of a scene. Code owns what is settled. */
  'talk-scene',
  /** A talk about a topic of the learner, with their own words. */
  'talk-free',
  /** A question of the learner about a word, a sentence or a rule of the page. */
  'ask-word',
  'ask-sentence',
  'ask-rule',
  /** Why an answer was a miss. Code has given the verdict and hands it in. */
  'explain-miss',
  /** "Could mine be right too?" after a miss without a name. The answer is a note, never a verdict. */
  'second-look',
  /** After a talk: another way to say single lines of the learner. Never called a mistake (ruling L4-1). */
  'corrections',
  /** A short text that ties the misses of a week together. Code has chosen them. */
  'week-lesson',
  /** The three uses that exist: parts of a sentence, new examples, a second translation. */
  'sentence-parts',
  'more-examples',
  'second-translation',
] as const;

export type TutorMove = (typeof TUTOR_MOVES)[number];

/** A guard of app/lib/ai/lm/guards.ts, or one of the four new ones (design/F4 4.5). */
export type GuardName =
  | GuardFailure
  /** The text says that an answer is right or wrong, against the verdict that code handed in. */
  | 'against-verdict'
  /** A correction that shares less than half of its words with the line it corrects. */
  | 'too-far'
  /** A correction for a line number that the talk does not have, or for a line of the partner. */
  | 'no-such-line'
  /** A correction that equals the line. */
  | 'same';

export interface AskStyle {
  /** true in every row (ruling L4-1: no part of the tutor is left out). false would take the move away from the class. */
  offered: boolean;
  /**
   * Talk only, else null. 'guided': code decides the kind of line, hands in the facts near it and says sums and
   * written replies itself (way A). 'plain': the whole card and the whole talk, and the model leads (way B).
   */
  way: 'guided' | 'plain' | null;
  /** Talk only: the facts of the card stand a second time behind the last line of the learner. */
  factsAgain: boolean;
  /** 'json' needs a model with a schema level above 'none'. With 'none' the builder falls back to 'lines'. */
  format: 'text' | 'lines' | 'json';
  /** The language of the instructions. A small model follows its own target language better (prompt.ts). */
  instructions: 'target' | 'english';
  maxTokens: number;
  temperature: number;
  /** The second try after a guard said no. null: one try only. */
  againTemperature: number | null;
  /** Lines of the learner that stay in the prompt. */
  historyTurns: number;
  /**
   * The most that the facts may take, in tokens (design/F4 4.3): the learner card, and in a second translation the lines
   * of the word list. 0: none.
   */
  contextTokens: number;
  thinking: Thinking;
  guards: readonly GuardName[];
}

const HARM: readonly GuardName[] = ['empty', 'think-tags', 'markup', 'wrong-language', 'too-long'];
const SCENE: readonly GuardName[] = [...HARM, 'new-number', 'verdict', 'repeat'];
/** What most rows share. A row names only what differs. */
const BASE = { offered: true, way: null, factsAgain: false, format: 'text', instructions: 'english', againTemperature: null, historyTurns: 0, thinking: 'off', guards: HARM } as const;

/** Rows that 'middle' and 'capable' share: everything that is no talk. */
const BIG = {
  'ask-word': { ...BASE, maxTokens: 300, temperature: 0.3, historyTurns: 6, contextTokens: 800 },
  'ask-sentence': { ...BASE, maxTokens: 300, temperature: 0.3, historyTurns: 6, contextTokens: 800 },
  'ask-rule': { ...BASE, maxTokens: 350, temperature: 0.3, historyTurns: 6, contextTokens: 1000 },
  'explain-miss': { ...BASE, maxTokens: 220, temperature: 0.3, againTemperature: 0.6, historyTurns: 4, contextTokens: 800, guards: [...HARM, 'against-verdict'] },
  'second-look': { ...BASE, format: 'json', maxTokens: 200, temperature: 0, contextTokens: 400, thinking: 'low' },
  corrections: { ...BASE, format: 'json', maxTokens: 900, temperature: 0.2, historyTurns: 40, contextTokens: 300, thinking: 'low', guards: [...HARM, 'no-such-line', 'same', 'too-far'] },
  'week-lesson': { ...BASE, maxTokens: 450, temperature: 0.3, contextTokens: 1200 },
  'sentence-parts': { ...BASE, format: 'lines', maxTokens: 220, temperature: 0, contextTokens: 0, guards: [...HARM, 'not-in-sentence'] },
  'more-examples': { ...BASE, format: 'lines', maxTokens: 120, temperature: 0.5, contextTokens: 300, guards: [...HARM, 'not-in-sentence', 'repeat'] },
  'second-translation': { ...BASE, maxTokens: 300, temperature: 0, contextTokens: 0, guards: [...HARM, 'length-ratio', 'new-number'] },
} as const satisfies Partial<Record<TutorMove, AskStyle>>;

/**
 * The values of 2026-12-27. 'small' is what the app has (TALK_LIMITS and the guards of way A). The talk rows of
 * 'middle' and 'capable' are way B of the bench with the harm guards. The next result of the bench changes
 * 'way' and 'factsAgain' of a row, or one family in MODEL_ROWS.
 */
export const ASK_TABLE = {
  'talk-scene': {
    small: { ...BASE, way: 'guided', instructions: 'target', maxTokens: 40, temperature: 0.3, againTemperature: 0.7, historyTurns: 12, contextTokens: 120, guards: SCENE },
    middle: { ...BASE, way: 'plain', factsAgain: true, maxTokens: 80, temperature: 0.4, againTemperature: 0.8, historyTurns: 40, contextTokens: 400, guards: [...HARM, 'verdict', 'new-number'] },
    capable: { ...BASE, way: 'plain', maxTokens: 80, temperature: 0.4, againTemperature: 0.8, historyTurns: 40, contextTokens: 400, guards: [...HARM, 'verdict'] },
  },
  'talk-free': {
    small: { ...BASE, way: 'plain', instructions: 'target', maxTokens: 60, temperature: 0.4, againTemperature: 0.8, historyTurns: 8, contextTokens: 200, guards: [...HARM, 'verdict', 'repeat'] },
    middle: { ...BASE, way: 'plain', maxTokens: 100, temperature: 0.5, againTemperature: 0.8, historyTurns: 40, contextTokens: 600, guards: [...HARM, 'verdict'] },
    capable: { ...BASE, way: 'plain', maxTokens: 100, temperature: 0.5, againTemperature: 0.8, historyTurns: 40, contextTokens: 600, guards: [...HARM, 'verdict'] },
  },
  'ask-word': {
    small: { ...BASE, maxTokens: 120, temperature: 0.2, againTemperature: 0.5, historyTurns: 2, contextTokens: 1200, guards: [...HARM, 'unknown-form'] },
    middle: BIG['ask-word'],
    capable: BIG['ask-word'],
  },
  'ask-sentence': {
    small: { ...BASE, maxTokens: 120, temperature: 0.2, againTemperature: 0.5, historyTurns: 2, contextTokens: 1200, guards: [...HARM, 'not-in-sentence'] },
    middle: BIG['ask-sentence'],
    capable: BIG['ask-sentence'],
  },
  'ask-rule': {
    small: { ...BASE, maxTokens: 120, temperature: 0.2, againTemperature: 0.5, historyTurns: 2, contextTokens: 1200, guards: [...HARM, 'unknown-form'] },
    middle: BIG['ask-rule'],
    capable: BIG['ask-rule'],
  },
  'explain-miss': {
    small: { ...BASE, maxTokens: 90, temperature: 0.2, againTemperature: 0.5, contextTokens: 1200, guards: [...HARM, 'against-verdict', 'not-in-sentence'] },
    middle: BIG['explain-miss'],
    capable: BIG['explain-miss'],
  },
  // A small model calls about one right sentence in ten wrong (F1 4.1), so the line of its test stands above both
  // of the next two moves. What it says is "another way to say it", never a mistake (ruling L4-1).
  'second-look': {
    small: { ...BASE, format: 'lines', maxTokens: 90, temperature: 0, contextTokens: 200 },
    middle: BIG['second-look'],
    capable: BIG['second-look'],
  },
  corrections: {
    small: { ...BASE, format: 'lines', maxTokens: 260, temperature: 0.2, againTemperature: 0.5, historyTurns: 12, contextTokens: 120, guards: [...HARM, 'no-such-line', 'same', 'too-far'] },
    middle: BIG.corrections,
    capable: BIG.corrections,
  },
  'week-lesson': {
    small: { ...BASE, maxTokens: 160, temperature: 0.2, againTemperature: 0.5, contextTokens: 500, guards: [...HARM, 'unknown-form'] },
    middle: BIG['week-lesson'],
    capable: BIG['week-lesson'],
  },
  'sentence-parts': {
    small: { ...BASE, format: 'lines', maxTokens: 160, temperature: 0, contextTokens: 0, guards: [...HARM, 'not-in-sentence'] },
    middle: BIG['sentence-parts'],
    capable: BIG['sentence-parts'],
  },
  'more-examples': {
    small: { ...BASE, format: 'lines', instructions: 'target', maxTokens: 80, temperature: 0.2, againTemperature: 0.6, contextTokens: 100, guards: [...HARM, 'not-in-sentence', 'repeat'] },
    middle: BIG['more-examples'],
    capable: BIG['more-examples'],
  },
  'second-translation': {
    small: { ...BASE, maxTokens: 200, temperature: 0, contextTokens: 200, guards: [...HARM, 'length-ratio', 'new-number'] },
    middle: BIG['second-translation'],
    capable: BIG['second-translation'],
  },
} as const satisfies Record<TutorMove, Record<ModelClass, AskStyle>>;

// ───────────────────────── families ─────────────────────────

/** One family of models. The first row whose pattern fits the lower-case model id wins. */
export interface ModelRow {
  /** Source of a regular expression. */
  pattern: string;
  /** The key of the test results: "gemma-4-e4b". One family, whatever provider serves it. */
  family: string;
  cls: ModelClass;
  /** Single fields that differ from the row of the class. */
  asks?: Partial<Record<TutorMove, Partial<AskStyle>>>;
}

export const MODEL_ROWS: readonly ModelRow[] = [
  { pattern: 'gemma-?4[-:]?e2b', family: 'gemma-4-e2b', cls: 'small' },
  { pattern: 'gemma-?4[-:]?e4b', family: 'gemma-4-e4b', cls: 'small' },
  { pattern: 'gemma-?4[-:]?12b', family: 'gemma-4-12b', cls: 'small' },
  // With thinking on, its first try runs out of room before the answer (measured).
  { pattern: 'gemma-?4[-:]?(?:26b|31b)', family: 'gemma-4-large', cls: 'middle', asks: { 'second-look': { thinking: 'off' }, corrections: { thinking: 'off' } } },
  { pattern: 'qwen3\\.5[-:]?(?:2b|4b|9b)', family: 'qwen-3.5-small', cls: 'small' },
  { pattern: 'qwen3\\.8[-:]?27b', family: 'qwen-3.8-27b', cls: 'middle' },
  { pattern: 'ministral', family: 'ministral-3', cls: 'small' },
  { pattern: 'claude-(?:sonnet|opus)', family: 'claude', cls: 'capable' },
  { pattern: 'claude-haiku', family: 'claude-haiku', cls: 'middle' },
  { pattern: 'gemini-nano|aion', family: 'browser-built-in', cls: 'small' },
  { pattern: 'gemini-[\\d.]+-flash', family: 'gemini-flash', cls: 'middle' },
  { pattern: 'gemini-', family: 'gemini', cls: 'middle' },
  { pattern: 'mistral-[\\d.]+-flash|mistral-small', family: 'mistral-flash', cls: 'middle' },
  { pattern: 'mistral-', family: 'mistral', cls: 'middle' },
  { pattern: 'gpt-', family: 'gpt', cls: 'middle' },
];

/**
 * A model that no row knows: 'small' where it runs on the learner's own hardware, 'middle' anywhere else.
 * Never 'capable': that class is earned by a measured run.
 */
export function rowOf(model: string, place: Place): Pick<ModelRow, 'family' | 'cls' | 'asks'> {
  const id = model.toLowerCase();
  const found = MODEL_ROWS.find((row) => new RegExp(row.pattern).test(id));
  if (found !== undefined) return found;
  return { family: 'unknown', cls: place === 'cloud' || place === 'address' ? 'middle' : 'small' };
}

/** The style of one move for one model. 'override' is the class the learner chose in Settings, when they did. */
export function styleOf(move: TutorMove, opts: { model: string; place: Place; override?: ModelClass }): AskStyle & { cls: ModelClass; family: string } {
  const row = rowOf(opts.model, opts.place);
  const cls = opts.override ?? row.cls;
  const base: AskStyle = ASK_TABLE[move][cls];
  const own = cls === row.cls ? row.asks?.[move] : undefined;
  return { ...base, ...own, cls, family: row.family };
}

// ───────────────────────── test results ─────────────────────────

/**
 * One measured run of one family on one move in one language. Written by the device run (scripts/ai-gates) and
 * by the bench, never by hand. app/lib/ai/tutor/results.json holds the list.
 */
export interface TestResult {
  family: string;
  /** The exact file or provider id that ran: "gemma-4-E4B-it-gpu@06ae3ca3", "anthropic/claude-sonnet-5.6". */
  modelId: string;
  via: ProviderId | 'bench';
  move: TutorMove;
  /** The language the model wrote in or about. */
  lang: Lang;
  /** 'second-translation' and 'sentence-parts': the other language. Else null. */
  source: Lang | null;
  samples: number;
  /** False, ungrammatical, or out of the role. */
  wrong: number;
  /** Correct, but it does not fit the place. */
  misfit: number;
  /** sha256 of the AskStyle row, the prompt builder text and the guard list. Another hash: not tested this way. */
  askHash: string;
  itemsHash: string;
  /** The ids of the blind judges. */
  judges: string[];
  /** The fluent person who read the outputs. Empty: nobody has. */
  readBy: string;
  readAt: string;
}

export const TEST_LIMITS = { minSamples: 60, wrongPer100: 3, misfitPer100: 10 } as const;

/**
 * What a screen may say about a model, a move and a language.
 *   'read'      within the limits, and a named fluent person has read the outputs.
 *   'judged'    within the limits for the blind judges. The judges are models: this is consistency, not truth.
 *   'weak'      over a limit. The line names the numbers.
 *   'untested'  no run, too few samples, or a run with another way of asking.
 */
export type Standing = 'read' | 'judged' | 'weak' | 'untested';

export function isWithinLimits(result: Pick<TestResult, 'samples' | 'wrong' | 'misfit'>): boolean {
  const { minSamples, wrongPer100, misfitPer100 } = TEST_LIMITS;
  if (result.samples < minSamples) return false;
  const wrongLimit = result.samples < 100 ? 1 : (result.samples * wrongPer100) / 100;
  return result.wrong <= wrongLimit && result.misfit <= (result.samples * misfitPer100) / 100;
}

export function standingOf(result: TestResult | undefined, askHash: string): Standing {
  if (result === undefined || result.askHash !== askHash || result.samples < TEST_LIMITS.minSamples) return 'untested';
  if (!isWithinLimits(result)) return 'weak';
  return result.readBy === '' ? 'judged' : 'read';
}

/** The one honest line. The screen has one sentence per standing and fills in the numbers. */
export interface InfoLine {
  standing: Standing;
  family: string;
  lang: Lang;
  /** null for 'untested'. */
  samples: number | null;
  wrong: number | null;
  misfit: number | null;
  readBy: string | null;
}

export function infoLine(opts: { results: readonly TestResult[]; family: string; move: TutorMove; lang: Lang; askHash: string }): InfoLine {
  const { results, family, move, lang, askHash } = opts;
  const found = results.find((result) => result.family === family && result.move === move && result.lang === lang && result.askHash === askHash);
  const standing = standingOf(found, askHash);
  if (found === undefined || standing === 'untested') return { standing: 'untested', family, lang, samples: null, wrong: null, misfit: null, readBy: null };
  return { standing, family, lang, samples: found.samples, wrong: found.wrong, misfit: found.misfit, readBy: found.readBy === '' ? null : found.readBy };
}
