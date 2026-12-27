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
 *   7. The plan for today of design/O2 is back (owner, L3-6) as a SUMMARY of the planner's steps:
 *      PlanPart, StepReason, PlanCard, DayState. The planner gains one optional input, `short`.
 *      SessionPlan and Step keep their types.
 *   8. SceneTalk gains what the tested talk prompt needs: role, lines, unknown and total (design/O5/DESIGN.md 10.2).
 *   9. `why` of an item is written when the course is built and read by a person (L3-9). No model writes it at run time.
 * The content zod schema (content/schema.ts) must infer exactly these types.
 */
import type { Both, ExplainLang, Gloss, Lang, Marked } from '#app/lib/lang';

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

/** An object: the answer is right language but not the one asked for, and `says` tells what it says differently. */
export type NudgeReason = 'empty' | 'near' | 'article' | 'synonym' | { says: Both };

/** A nudge is not a verdict: it writes no event and the learner types again. */
export type CheckResult =
  | {
      kind: 'verdict';
      verdict: Verdict;
      closest: string;
      /** A synonym of a noun whose own article the word list does not know: it was judged without one. */
      isArticleUnchecked?: true;
    }
  | { kind: 'nudge'; reason: NudgeReason };

// ───────────────────────── course items ─────────────────────────

/** Right language that is not the answer: another shade, or not the form of the unit. A nudge, never a miss. */
export interface Other {
  answer: string;
  says: Both;
}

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
  /** One extra sentence for this item, when the tag text does not explain it. The app has no model call for it. */
  why?: Both;
  /** One sentence above the exercise, when the meaning alone does not decide the answer. */
  situation?: Both;
  other?: Other[];
  /** The whole word is typed, although the right answers begin with the hint. */
  whole?: true;
  /** What the other person said just before, in the course language. */
  before?: { who: string; text: string; meaning: Both };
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

export type UnitCheck = 'schema' | 'keys' | 'forms' | 'vocabulary' | 'languagetool' | 'zemberek' | 'blind2' | 'solved-once' | 'human';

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
  /** Our own courses are A1 and A2. A course a learner made can go higher. */
  level: 'A1' | 'A2' | 'B1' | 'B2' | 'C1';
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
  /**
   * Code ticks the goal when one phrase occurs anywhere in the line (phraseOccurs in tutor/check/phrase.ts).
   * A "*" on its own stands for one word or more: "ich möchte *". A "*" at the end of a word stands for any
   * ending, also none: "iki çay*" fits "iki çay" and "iki çayı". Case, marks and left-off dots decide nothing.
   * A goal that is not ticked is not a mistake.
   */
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

/** What a price can count for besides the number of things: "drei Nächte", "für zwei Personen". */
export type TalkUnit = 'night' | 'person';

/** What the learner says to settle a matter, and what follows from it. Every text is in the language of the scene. */
export interface TalkAnswer {
  /** Unique in the scene. `SceneTalk.totalOf` points at it. */
  id: string;
  /**
   * Same rules as SceneGoal.phrases. Write what only this answer would say: "ich nehme * kuchen", not "kuchen",
   * because "Haben Sie Kuchen?" orders nothing. A sentence with a negation settles nothing, unless the phrase has it too.
   */
  phrases: string[];
  /** One short sentence for the model, never shown: "Die andere Person bezahlt mit Karte." */
  note: string;
  /** What the partner says at this moment. Code says it when the guards stop the model twice: "Gern, mit Karte." */
  say?: string;
  /** The price sentence, copied from `facts`. Code says it for a question about the sum when `total` does not fit. */
  price?: string;
  /** The price counts again for each of these: `['night', 'person']` for "Das Frühstück kostet 12 Euro." */
  per?: TalkUnit[];
}

/**
 * One thing that is settled in a talk: what is ordered, how it is paid, which time is agreed.
 * Code owns it. It reads it from the learner's lines, tells the model, and stops a partner line that asks for it again.
 */
export interface TalkMatter {
  id: string;
  /** Empty for a matter that only waits for others, such as "Noch einen Wunsch?". */
  answers: TalkAnswer[];
  /** Words of a partner sentence that asks for this matter or offers it: "bar oder mit karte". Same rules as phrases. */
  asks: string[];
  /** Things ordered add up. Without it a new answer replaces the old one, and `asks` is over after the first. */
  many?: true;
  /** Ids of matters that must be settled before the partner may ask for this one. */
  after?: string[];
}

/**
 * The scene card of a talk with the model. Every text is in the language of the scene.
 * Any language may have one. It is used when the learner has a model.
 */
export interface SceneTalk {
  /** Who the model plays, as the prompt needs it: "Verkäuferin in einer Bäckerei". */
  role: string;
  /** Whole sentences, with final prices and times. The only things the model may state about the scene. */
  facts: string[];
  /**
   * What this person knows besides `facts`, 25 to 35 short sentences that the partner can say as they are. With the
   * plain negatives, "Kartoffeln habe ich heute leider nicht.", because a seller who does not know his stall is odd.
   */
  knows?: string[];
  /** 3 to 5 sentences that fit the partner. One of them is used when the guards stop the model twice. */
  lines: string[];
  /** The sentence with the sum. Code says it when the learner asks, because the model must not add up. */
  total?: string;
  /** What the partner says about a thing that is not in `facts`: "Das weiß ich leider nicht." */
  unknown: string;
  /** What can be settled here. A scene without it keeps the written dialogue, the model does not play it. */
  matters?: TalkMatter[];
  /** The answers that `total` adds up. Code says `total` only when exactly these are settled. */
  totalOf?: string[];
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

/** Verified teacher's notes per word ("word:<conceptId>") or unit ("unit:<unitId>"), in each explanation language. */
export type TeacherNotesMap = Record<string, Partial<Record<ExplainLang, string>>>;

/** The content of one course pack file. */
export interface CoursePack {
  schema: 1;
  lang: Lang;
  version: string;
  units: Unit[];
  tags: ErrorTag[];
  scenes: Scene[];
  teacherNotes?: TeacherNotesMap;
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
  /** "<day>:<session number>". Without the device, so that two devices of one learner draw the same exercises. */
  seed: string;
  size: Size;
  /** Days since the last answer, null when there is no history at all. */
  daysAway: number | null;
  due: Card[];
  /** Steps already due on each of the next seven days. */
  load: number[];
  introducedToday: { words: number; units: number };
  /**
   * Item keys, ranked as O1 section 4 says: starred, looked up twice, looked up once, topic words, words of the open unit.
   * While the learner has started no unit (profile source 'own'), the caller passes their own words only.
   */
  newWords: string[];
  /** Resolved by the unit gate, null when no unit may open. Always null while the profile source is 'own'. */
  nextSkill: string | null;
  /** May hold one extra pool for "make a sentence", see OWN_SENTENCES. */
  skills: Map<string, Skill>;
  /**
   * "Only 3 minutes today": the budget of size 'short' whatever `size` says, and nothing new.
   * No new word, no new unit, no weak-spot extra. Due items and the one production step stay.
   * A choice per day on the plan card. It is not stored and not a profile setting.
   */
  short?: true;
}

export interface SessionPlan {
  mode: Mode;
  steps: Step[];
  dueShown: number;
  seconds: number;
}

/**
 * Pure: the same input gives the same steps. It never reads the whole log. Owner: tutor.
 * SessionPlan is the return value of the reference planner that was simulated, and it does not change:
 * `steps` is the page a session fills, `seconds` is the estimate, `mode` picks the copy after a long break.
 * Nothing about a running session is stored: leaving loses nothing, and the next opening plans again from the log.
 */
export type PlanSession = (input: PlanInput) => SessionPlan;

/**
 * Where an item came from: "From your page, Tuesday". O1's groups by origin are the reasons of the plan.
 * Computed for display from the LearnerItem row and the item key. The planner does not know it.
 */
export type ItemOrigin =
  | { kind: 'page'; entryId: string | null; day: string | null }
  | { kind: 'starred' }
  | { kind: 'list' }
  | { kind: 'room' }
  | { kind: 'topic'; topic: string }
  | { kind: 'course'; unitId: string };

// ───────────────────────── the plan for today ─────────────────────────
// Owner decision L3-6: Practice opens on the plan of design/O2 sections 3.7 and 3.8, drawn in O1's look.
// Everything below is derived from SessionPlan. The planner itself knows no part and no reason.

/** The three lines of the plan card. */
export type PlanPart = 'bring-back' | 'new' | 'make';

export function partOf(step: Step): PlanPart {
  if (step.kind === 'review-word') return 'bring-back';
  if (step.kind === 'meet-word' || step.kind === 'first-recall') return 'new';
  if (step.kind === 'rule') return step.form === 'full' ? 'new' : 'bring-back';
  if (step.why === 'production') return 'make';
  return step.why === 'new' ? 'new' : 'bring-back';
}

/**
 * Why a step is in the plan: one line of copy per step, and one or two per part of the card.
 *   'missed'     the card's last rating is 'again': "This was hard on Tuesday".
 *   'origin'     a word with a known origin: "From your page, Tuesday", "You looked this up twice", "Starred".
 *   'rule'       an exercise or the card of a unit. `isNew`: the rule is new today.
 *   'weak-spot'  two extra exercises of a unit whose error tags came up lately.
 *   'make'       the production step, with the source of its sentence.
 *   'due'        nothing else is known: "Due today".
 */
export type StepReason =
  | { kind: 'due' }
  | { kind: 'missed'; day: number }
  | { kind: 'origin'; origin: ItemOrigin; lookups: number }
  | { kind: 'rule'; unitId: string; isNew: boolean }
  | { kind: 'weak-spot'; unitId: string }
  | { kind: 'make'; from: 'unit' | 'own-sentence' | 'sentence-bank' };

/** What the reason of one step is read from. The caller looks these up in the store. */
export interface ReasonFacts {
  card: Card | null;
  origin: ItemOrigin | null;
  /** LearnerItem.lookups, 0 when the item has no row. */
  lookups: number;
}

/** Pure. Owner: tutor. */
export type ReasonOf = (step: Step, facts: ReasonFacts) => StepReason;

/** One line of the plan card. */
export interface PlanLine {
  /** Steps of this part in the full plan. With 0 the line is not drawn. */
  steps: number;
  /** The reasons of its steps, the most frequent first, each kind and origin once. The card prints one or two. */
  reasons: StepReason[];
  /** For 'new': the unit whose rule is new today, which the card names. null when today brings words only. */
  unitId: string | null;
}

/**
 * Derived on every opening of /practice from what travels, so that every device of the learner says the same.
 *   'first'    no answer exists at all.
 *   'ready'    the plan has steps and none was answered today.
 *   'started'  something of the plan of today is done and steps remain.
 *   'done'     the answers of today, from any device, leave nothing of the plan of the day.
 *   'quiet'    the plan has no step: nothing is due and nothing new waits.
 */
export type DayState = 'first' | 'ready' | 'started' | 'done' | 'quiet';

/** What the plan card shows. It never lists the words that are due: reading the answers first would spoil the recall. */
export interface PlanCard {
  day: number;
  state: DayState;
  parts: Record<PlanPart, PlanLine>;
  /** The estimate for the full plan: SessionPlan.seconds, rounded up to minutes. The copy says "about". */
  minutes: number;
  /** The estimate of the short plan. null when the short plan would equal the full one, so no second button is drawn. */
  shortMinutes: number | null;
  /**
   * One line in the part 'new' while the learner has started no unit: "Start the course with <unit title>".
   * A tap sets the profile to source 'course' with this unit, and the course list lets the learner pick another.
   * null when a unit is started, or the course pack is absent or under its floor.
   * With no own word waiting, the part 'new' has 0 steps and this line stands alone.
   */
  courseOffer: { unitId: string } | null;
}

/** What /practice and the practice strip get. `reasons` has one entry per step of `full`. */
export interface Today {
  card: PlanCard;
  full: SessionPlan;
  /** Planned with `short: true`. null when it equals `full`, and when `full` is the rest of a started plan. */
  short: SessionPlan | null;
  reasons: StepReason[];
  /** Set when the learner has started the plan of today: `full` is what is left of it. */
  /** Set when `full` is another round, after what was done today. Its first line marks where the round begins. */
  startsRound?: true;
  resumed?: {
    /** How many lines are behind the learner. */
    done: number;
    /** For each step of `full`: a second try after a miss. */
    isRepeat: boolean[]; replayed: number;
  };
}

/** Owner: tutor. It reads the store through the ports, calls PlanSession twice and ReasonOf per step. */
export type PlanToday = (now: number) => Promise<Today>;

/**
 * How "make a sentence" is filled, in this order. It is never a gap or a form exercise. The planner draws its one
 * production step from a Skill pool, as design/O3/ref/planner.ts does.
 *   1. A 'translate' item of a course skill with two good days (O3, unchanged).
 *   2. Only when no such skill exists, the caller adds ONE extra Skill to PlanInput.skills, with the key
 *      skillKey(lang, OWN_SENTENCES), introduced: true, reps: 2, heat: 0, and a pool of 'translate' entries:
 *      a. ownSentenceId(): the sentence a word of today's plan was opened in, when the reader typed that
 *         sentence in the learned language themselves (the page entry's `from` is the learned language)
 *         and it has 14 words or fewer. The task is its translation. The reference is the reader's own sentence.
 *      b. bankSentenceId(): a pair of the sentence bank that holds a word of today's plan.
 *      A sentence that a machine translated INTO the learned language is never a reference.
 *   3. Else the plan has no production step, and the card draws two lines.
 * The extra pool has no card and is never due. Its answer is recorded against the WORD, see ResolvedExercise.
 */
export const OWN_SENTENCES = 'own';

export function ownSentenceId(learnerItemId: string): string {
  return `own:${learnerItemId}`;
}

export function bankSentenceId(sentenceId: string): string {
  return `bank:${sentenceId}`;
}

/** Who wrote one sentence of the bank. */
export interface SentenceAuthor {
  /** The number of the sentence on tatoeba.org. */
  id: string;
  author: string;
}

/** The licence of the bank asks for the names wherever a text stands. The two texts of a pair are two sentences, mostly of two people. */
export interface SentenceCredit {
  target: SentenceAuthor;
  gloss: Partial<Record<Lang, SentenceAuthor>>;
}

/** One exercise step, ready for the session page. */
export interface ResolvedExercise {
  /** From the course pack by its id, or built at run time for an own or bank sentence (a TranslateItem, so it is open). */
  item: ExerciseItem;
  /** The item key the answer event is written against. For an own or bank sentence: the key of its word, never the pool. */
  recordKey: string;
  /** Only for a sentence of the bank. */
  credit?: SentenceCredit;
}

/** Owner: tutor. null when the exercise is gone, for example after a pack update. The session then skips the step. */
export type ResolveExercise = (step: Extract<Step, { kind: 'exercise' }>) => ResolvedExercise | null;

// ───────────────────────── checking and feedback ─────────────────────────

export interface CheckContext {
  lang: Lang;
  /** Every form of the word list and the course, normalised. It stops "öldü" from passing for "oldu". */
  knownForms: ReadonlySet<string>;
  /** True when this answer already got a nudge. */
  nudged: boolean;
  /** True for a dictionary form of the word list, which has no ending. Absent where no list is at hand. */
  isBaseForm?: (word: string) => boolean;
  /** The dictionary form behind the line, when the screen knows it and the item does not say. */
  base?: string | null;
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
  /** The synonyms of `also` that the word list has as words of their own, with their article. */
  alsoKeys?: Pick<RecallKey, 'lemma' | 'article' | 'gender'>[];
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
