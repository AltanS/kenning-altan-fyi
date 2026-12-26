/**
 * CONTRACT 2 of 8. Target path in the app: app/lib/tutor/types.ts
 * Owner after the fan-out: lead. The tutor owner proposes changes, the lead applies them.
 *
 * Base: design/O3/ref/types.ts, which was run with the reference checker, planner and validator
 * and with 106 sample items. The screens follow design/O1 (owner decision A). Where O1 section 11
 * asks for another item or verdict type, this file keeps the type that was run and gives O1's
 * screens what they need by derivation (see AnswerMode, ItemOrigin). Changes against O3:
 *   1. GapItem gains `open?: true` (an authored gap whose key cannot be complete).
 *   2. AnswerEvent gains `ms?: number`.
 *   3. MarkEvent loses 'declined'. O1's "Leave it out" is a 'hide' mark on the item key.
 *   4. ErrorTag.ask is optional: O1's miss shows the answer at once, so no screen asks first.
 *   5. Unit gains `triggers`, `rule.mix` (both from O1) and `readBy` (O6). UnitCheck gains 'vocabulary'.
 *   6. Rule tables and examples are Marked text (see app/lib/lang.ts).
 * The content zod schema (content/schema.ts) must infer exactly these types.
 */
import type { Both, Gloss, Lang, Marked } from '#app/lib/lang';

// ───────────────────────── verdicts ─────────────────────────

export type Rating = 'again' | 'hard' | 'good' | 'easy';

/** 'mark': accent, apostrophe, capital or spacing. 'letter': base letter for a marked one. 'typo': one edit. */
export type Slip = 'mark' | 'letter' | 'typo';

/**
 * Three verdicts and no fourth.
 * A closed item that matches no list is `miss` with `errorTag: null`.
 * An open item that matches no list is `not-checked`. Code gives every verdict. No model does.
 */
export type Verdict =
  | { kind: 'correct'; slip: Slip | null }
  | { kind: 'miss'; errorTag: string | null }
  | { kind: 'not-checked' };
export type VerdictKind = Verdict['kind'];

export type NudgeReason = 'empty' | 'near' | 'article' | 'synonym';

/** A nudge is not a verdict: it writes no event and the learner types again. */
export type CheckResult =
  | { kind: 'verdict'; verdict: Verdict; closest: string }
  | { kind: 'nudge'; reason: NudgeReason };

// ───────────────────────── course items ─────────────────────────

/** A named wrong answer. `answer` may be a pattern. `tag` is an id from tags.json. */
export interface Wrong {
  answer: string;
  tag: string;
}

/**
 * Patterns in `accepted` and `wrong[].answer`: "(x)" is optional, "[a|b]" is a
 * choice, no nesting, at most 64 variants. The first variant is the model answer.
 */
interface ItemBase {
  id: string;
  /** The meaning in the three languages other than the course language. Shown before the answer. */
  gloss: Gloss;
  /** Only when the marks themselves are the lesson and no named wrong answer can say so. */
  strict?: true;
  /** One extra sentence for this item, when the tag text does not explain it. */
  why?: Both;
}

/** Exactly one GAP_MARK in `sentence`. Closed unless `open` is set. */
export interface GapItem extends ItemBase {
  type: 'gap';
  sentence: string;
  /** The base word or hint shown after the sentence. */
  cue?: string;
  accepted: string[];
  wrong: Wrong[];
  /** Set by an author when the key cannot be complete. Then an unlisted answer is "not checked". */
  open?: true;
}

/** The options are `accepted[0]` plus every `wrong[].answer`, shuffled by the session seed. Closed. */
export interface ChooseItem extends ItemBase {
  type: 'choose';
  sentence: string;
  cue?: string;
  accepted: [string];
  wrong: Wrong[];
}

/** Every correct order is a key. Open. */
export interface OrderItem extends ItemBase {
  type: 'order';
  tokens: string[];
  accepted: string[];
  wrong: Wrong[];
}

/** `slot` is a slot id such as 'dat.sg'. The learner reads its label from the locale file, never the id. Closed. */
export interface FormItem extends ItemBase {
  type: 'form';
  lemma: string;
  slot: string;
  accepted: string[];
  wrong: Wrong[];
}

/** The gloss is the task. Open. */
export interface TranslateItem extends ItemBase {
  type: 'translate';
  accepted: string[];
  wrong: Wrong[];
}

export type ExerciseItem = GapItem | ChooseItem | OrderItem | FormItem | TranslateItem;
export type ExerciseType = ExerciseItem['type'];

export const GAP_MARK = '___';

/** Open: an unlisted answer is "not checked". Closed: an unlisted answer is a miss without a name. */
export function isOpenItem(item: ExerciseItem): boolean {
  return item.type === 'order' || item.type === 'translate' || (item.type === 'gap' && item.open === true);
}

/**
 * How the answer field of a gap or form item is drawn (lead ruling L2-6, O1 "the stem is printed").
 * 'ending': every accepted answer starts with the stem, so the stem is printed
 * and only the ending is typed. The checker gets stem plus typed text.
 * 'whole': the stem changes (durak, durağa), so the whole form is typed.
 * The stem is `cue` for a gap and `lemma` for a form item, minus -mek or -mak for a Turkish verb.
 */
export type AnswerMode = { mode: 'ending'; stem: string } | { mode: 'whole' };
export type ResolveAnswerMode = (item: GapItem | FormItem, lang: Lang) => AnswerMode;

/** Lives in content/course/<lang>/tags.json. `unit` is its home. */
export interface ErrorTag {
  id: string;
  unit: string;
  /** A question that leads to the answer. Not shown in this round, so authors need not write it. */
  ask?: Both;
  /** One or two sentences that state the rule: the "one sentence why" under "You wrote ... Here it is ...". */
  say: Both;
}

export type UnitCheck = 'schema' | 'keys' | 'forms' | 'vocabulary' | 'languagetool' | 'zemberek' | 'blind2' | 'human';

export interface RuleTable {
  head: Both[];
  rows: Marked[][];
}

export interface RuleExample {
  target: Marked;
  gloss: Gloss;
}

/** One side of the pair that is easy to mix up (O1 "mix"). */
export interface MixSide {
  target: Marked;
  gloss: Gloss;
  says: Both;
}

export interface UnitRule {
  /** One sentence, 110 characters or fewer. Also the hint, and the message for a miss without a name. */
  short: Both;
  body: Both;
  table?: RuleTable;
  examples: RuleExample[];
  /** One note per SOURCE language of a learner, written in English and German. */
  contrast: Partial<Record<Lang, Both>>;
  mix?: [MixSide, MixSide];
}

/** When a looked-up word or sentence links to this rule card. */
export interface UnitTriggers {
  /** Form slots this unit teaches, such as 'dat.sg'. */
  slots: string[];
  /** Function words this unit teaches, such as 'weil'. */
  words: string[];
}

export interface Unit {
  schema: 1;
  id: string;
  lang: Lang;
  order: number;
  level: 'A1' | 'A2';
  title: Both;
  goal: Both;
  requires: string[];
  rule: UnitRule;
  /** Ids from tags.json. Each one is at home in this unit or an earlier one. */
  tags: string[];
  /** Concept ids that are new in this unit, 12 or fewer. */
  vocab: string[];
  items: ExerciseItem[];
  triggers?: UnitTriggers;
  /** Written by the check script, never by an author. */
  checks: UnitCheck[];
  /** The name of the fluent person who read the unit. 'human' in `checks` is invalid without it. */
  readBy?: string;
}

// ───────────────────────── scenes ─────────────────────────

export type Address = 'du' | 'Sie' | 'tú' | 'usted' | 'sen' | 'siz' | 'you';

export interface SceneGoal {
  id: string;
  say: Both;
  /** Code ticks the goal when one phrase occurs. "*" is a wildcard. A goal that is not ticked is not a mistake. */
  phrases: string[];
  model: string;
  gloss: Gloss;
}

export interface SceneTurn {
  id: string;
  partner: string;
  gloss: Gloss;
  goal?: string;
  /** The task of the scripted path. It writes no review event. */
  task: ExerciseItem;
}

/** Only for a language and device whose 'talk' gate passed. */
export interface SceneTalk {
  /** The only things the model may state about the scene. */
  facts: string[];
  opening: string;
  close: string;
  maxTurns: number;
}

export interface Scene {
  schema: 1;
  id: string;
  lang: Lang;
  level: 'A1' | 'A2';
  /** The unit that must be open. */
  after: string;
  title: Both;
  setting: Both;
  partner: { name: string; who: Both; address: Address };
  goals: SceneGoal[];
  turns: SceneTurn[];
  talk?: SceneTalk;
}

/** The content of one course pack file. */
export interface CoursePack {
  schema: 1;
  lang: Lang;
  version: string;
  units: Unit[];
  tags: ErrorTag[];
  scenes: Scene[];
}

// ───────────────────────── the log and the cards ─────────────────────────

interface EventBase {
  id: string;
  itemKey: string;
  /** Epoch ms on the device that wrote it. */
  at: number;
  /** The learning day, fixed when the event is written. See learningDay(). */
  day: number;
  deviceId: string;
}

/**
 * One answer. It never holds the text that the learner typed.
 * A miss shows both forms at once (O1). There is no second try, so every miss is `rating: 'again'`.
 * "That was a slip, let me redo it" writes a 'void' mark for this event, and the new answer counts.
 */
export interface AnswerEvent extends EventBase {
  kind: 'answer';
  exercise: ExerciseType | 'recall' | 'flip' | 'legacy';
  exerciseId: string | null;
  verdict: VerdictKind;
  rating: Rating;
  hintUsed: boolean;
  /** True for a repeat of a miss in the same session. The scheduler ignores it. */
  retry: boolean;
  errorTag?: string;
  /** Time on the step, capped at 120000. For the minute estimate only, never for a rating. */
  ms?: number;
}

/**
 * 'void' cancels the event `ref`: "That was a slip", and "put it back" for a 'hide'.
 * 'hide' with an item key as `ref` is O1's "Leave it out": the card gets status 'hidden' and the item
 * is never planned, on every device. It works before the first answer too.
 * 'hide' with an exercise id as `ref` takes one broken exercise out ("This is not right").
 * 'known' says "I know this word". No screen of this round writes it.
 */
export interface MarkEvent extends EventBase {
  kind: 'void' | 'hide' | 'known';
  ref: string;
}

export type ReviewEvent = AnswerEvent | MarkEvent;

/** Derived from the log by FoldCard. Never synced. There is no other way to write one. */
export interface Card {
  itemKey: string;
  kind: 'word' | 'skill';
  status: 'active' | 'known' | 'hidden';
  firstDay: number;
  lastDay: number;
  /** NEVER for a card that is known or hidden. */
  dueDay: number;
  stability: number;
  difficulty: number;
  reps: number;
  lapses: number;
  lastRating: Rating;
}

/** The scheduler. Pure and synchronous: the store calls it inside its own transaction. Owner: tutor. */
export type FoldCard = (itemKey: string, events: readonly ReviewEvent[]) => Card | null;

export const DAY_MS = 86_400_000;
/** A learning day starts at 04:00 local time. */
export const ROLLOVER_MS = 4 * 3_600_000;
/** The due day of a card that is known or hidden. */
export const NEVER = 9_999_999;
/** A word is "safe" when its stability is this many days or more. The copy says "expects", never "knows". */
export const SAFE_STABILITY_DAYS = 14;

/** The learning day of an instant. The boot script and the engine use this one formula. */
export function learningDay(at: number, offsetMinutes = -new Date(at).getTimezoneOffset()): number {
  return Math.floor((at + offsetMinutes * 60_000 - ROLLOVER_MS) / DAY_MS);
}

// ───────────────────────── item keys ─────────────────────────

/** 'r': see the word, recall the meaning. 'p': see the meaning, produce the word. */
export type Direction = 'r' | 'p';

function escapeKeyPart(text: string): string {
  return text.replaceAll('%', '%25').replaceAll(':', '%3A');
}

/** A word of the core list: "c:key.lock:de:p". */
export function conceptKey(input: { conceptId: string; lang: Lang; direction: Direction }): string {
  return `c:${input.conceptId}:${input.lang}:${input.direction}`;
}

/** An own word outside the core list: "w:tr:kapıcı:de:r". The lemma keeps its capital. One card per word, also with two meanings. */
export function wordKey(input: { lang: Lang; lemma: string; glossLang: Lang; direction: Direction }): string {
  return `w:${input.lang}:${escapeKeyPart(input.lemma)}:${input.glossLang}:${input.direction}`;
}

/** The grammar skill of a unit: "s:de:de.a1.08". One card per unit, not one per sentence. */
export function skillKey(lang: Lang, unitId: string): string {
  return `s:${lang}:${unitId}`;
}

export function cardKindOf(itemKey: string): Card['kind'] {
  return itemKey.startsWith('s:') ? 'skill' : 'word';
}

// ───────────────────────── the plan ─────────────────────────

export type Size = 'short' | 'normal' | 'long';
export type Mode = 'first' | 'normal' | 'return';
export type StepWhy = 'due' | 'new' | 'weak-spot' | 'production';

/** Exactly the Step of design/O3/ref/planner.ts, so the reference planner ports unchanged. */
export type Step =
  | { kind: 'review-word'; itemKey: string }
  | { kind: 'exercise'; itemKey: string; exerciseId: string; why: StepWhy }
  | { kind: 'rule'; itemKey: string; form: 'full' | 'recap' }
  | { kind: 'meet-word'; itemKey: string }
  | { kind: 'first-recall'; itemKey: string };

/** One exercise as the planner sees it. `lastSeen` is a learning day from the log, null when never shown. */
export interface PoolItem {
  id: string;
  type: ExerciseType;
  lastSeen: number | null;
}

export interface Skill {
  itemKey: string;
  reps: number;
  introduced: boolean;
  heat: number;
  pool: PoolItem[];
}

export interface PlanInput {
  today: number;
  /** "<deviceId>:<day>:<session number>". */
  seed: string;
  size: Size;
  /** Days since the last answer, null when there is no history at all. */
  daysAway: number | null;
  due: Card[];
  /** Steps already due on each of the next seven days. */
  load: number[];
  introducedToday: { words: number; units: number };
  /** Item keys, ranked as O1 section 4 says: starred, looked up twice, looked up once, topic words, words of the open unit. */
  newWords: string[];
  /** Resolved by the unit gate, null when no unit may open. */
  nextSkill: string | null;
  skills: Map<string, Skill>;
}

export interface SessionPlan {
  mode: Mode;
  steps: Step[];
  dueShown: number;
  seconds: number;
}

/**
 * Pure: the same input gives the same steps. It never reads the whole log. Owner: tutor.
 * SessionPlan stays, although the plan card of design/O2 is gone, because it is the return value of the
 * reference planner that was simulated: `steps` is the page a session fills, `dueShown` plus the new
 * steps is the one number on Practice and on the practice strip, and `mode` picks the copy after a long break.
 * Nothing about a running session is stored: leaving loses nothing, and the next opening plans again from the log.
 */
export type PlanSession = (input: PlanInput) => SessionPlan;

/**
 * Where an item came from, for the groups on Practice ("From your page, Tuesday") and one line of copy.
 * Computed for display from the LearnerItem row and the item key. The planner does not know it.
 */
export type ItemOrigin =
  | { kind: 'page'; entryId: string | null; day: string | null }
  | { kind: 'starred' }
  | { kind: 'list' }
  | { kind: 'room' }
  | { kind: 'topic'; topic: string }
  | { kind: 'course'; unitId: string };

// ───────────────────────── checking and feedback ─────────────────────────

export interface CheckContext {
  lang: Lang;
  /** Every form of the word list and the course, normalised. It stops "öldü" from passing for "oldu". */
  knownForms: ReadonlySet<string>;
  /** True when this answer already got a nudge. */
  nudged: boolean;
}

export interface RecallKey {
  lemma: string;
  /** null when the language has no gender, or the gender is not known to us. Then nothing is asked. */
  gender: 'm' | 'f' | 'n' | null;
  /** The article as it is said, so "el agua" keeps el. */
  article: string | null;
  /** Other words with the same meaning. They are right as they are. */
  also: string[];
  /** Words that share the prompt but mean something else. They get a second look. */
  near: string[];
}

export type CheckItem = (item: ExerciseItem, typed: string, context: CheckContext) => CheckResult;
export type CheckRecall = (key: RecallKey, typed: string, context: CheckContext) => CheckResult;

export interface DiffToken {
  text: string;
  isChanged: boolean;
}

/** The miss message is built from data. No text is generated. The learner's own text is never marked. */
export interface Feedback {
  /** Copy keys. The words live in the locale files, the rule text in the pack. No frame says "wrong". */
  frame: 'right' | 'right-exact-form' | 'different' | 'not-checked';
  given: string;
  right: string;
  diff: DiffToken[];
  /** The `say` of the error tag, or the short rule when the miss has no name. */
  say: string | null;
  /** The `why` of this one item. */
  note: string | null;
  linkToRule: boolean;
}

/**
 * What the session records for one answer (design/O3/ENGINE.md section 4, with O1's miss):
 *   right at the first try, or slip 'mark'              correct       good
 *   slip 'letter' or 'typo' ("almost")                  correct       hard
 *   right after the Hint button                         correct       hard
 *   miss with a name, or without one                    miss          again
 *   not checked, the learner says theirs is right       not-checked   good
 *   not checked, the learner wants it back              not-checked   again
 *   flip card: "Not yet", "Knew it", "Easy"             miss/correct  again, good, easy
 */
export interface AnswerOutcome {
  verdict: Verdict;
  hintUsed: boolean;
  /** The learner's own grade, for a flip card or a not-checked answer. */
  self: Rating | null;
}
export type RateAnswer = (outcome: AnswerOutcome) => Rating;
