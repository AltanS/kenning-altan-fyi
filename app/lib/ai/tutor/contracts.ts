/**
 * F4 CONTRACT 4 of 7.
 * Owner after the fan-out: lead. TUTOR implements it, SCREENS draws it.
 *
 * ONE TUTOR, TWO VOICES (ruling L1-2 stands). The written voice is code and content: the word list, the rule
 * cards, the texts of the error tags, the sentence bank, the scripted scenes. It answers on every device with no
 * network. The model voice adds to it where a model is set for the role 'tutor', and every text of it is marked.
 *
 * WHAT A MODEL NEVER DOES (ruling R4), and where code holds it:
 *   1. It writes no review event. Nothing under app/lib/ai/ can load the writer of the review log
 *      (tests/unit/ai/tutor-writes-nothing.test.ts walks the imports).
 *   2. It gives no verdict. 'explain-miss' and 'second-look' get the verdict of the checker as an input, and the
 *      guard 'against-verdict' drops a text that speaks against it.
 *   3. It writes no word entry by itself. The one way from model text to practice is PracticeDoor, and that takes
 *      a LearnerConsent, which only a tap makes.
 */
import type { SecondRequest, SentenceNote, TalkLine } from '#app/lib/ai/contracts';
import type { ExplainLang, Lang } from '#app/lib/lang';
import type { GuardName, InfoLine, ModelClass, Standing, TutorMove } from './ask-table';
import type { AiProblem, ModelRef, Place, ProviderId } from '#app/lib/ai/model/port';
import type {
  CheckTranslationAlternative,
  CheckTranslationExample,
  CheckTranslationRequest,
  CheckTranslationResult,
  CheckVerdict,
  ShownTranslation,
  ShownTranslationSource,
} from './moves/check-translation';
import type {
  ExploreEntryRequest,
  ExploreEntryResult,
  ExploreExample,
  ExploreRelatedItem,
  ExploreRelatedKind,
} from './moves/explore-entry';

export type {
  CheckTranslationAlternative,
  CheckTranslationExample,
  CheckTranslationRequest,
  CheckTranslationResult,
  CheckVerdict,
  ShownTranslation,
  ShownTranslationSource,
  ExploreEntryRequest,
  ExploreEntryResult,
  ExploreExample,
  ExploreRelatedItem,
  ExploreRelatedKind,
};

// ───────────────────────── where the tutor is asked ─────────────────────────

/**
 * The thing on the screen that a question is about. Each one is an entry point (design/F4 4.2).
 * 'miss' carries what the learner typed. It lives in the screen for that moment and is never stored.
 */
export type TutorAnchor =
  | { kind: 'word'; lang: Lang; lemma: string; itemId: string | null; conceptId: string | null }
  | { kind: 'sentence'; lang: Lang; text: string; translation: string; translationLang: Lang; entryId: string | null }
  | { kind: 'rule'; lang: Lang; unitId: string }
  | { kind: 'miss'; lang: Lang; itemKey: string; exerciseId: string; typed: string; right: string; errorTag: string | null }
  | { kind: 'scene'; lang: Lang; sceneId: string }
  | { kind: 'free'; lang: Lang; topic: string | null }
  | { kind: 'week'; lang: Lang; week: number };

export type AnchorKind = TutorAnchor['kind'];

// ───────────────────────── what the tutor knows ─────────────────────────

export type TutorLevel = 'A1' | 'A2' | 'B1';

/**
 * One fact about the learner, as one short line of text. Code reads it from the device: the profile, the items,
 * the cards, the review log of 14 days, the course pack. No line holds a text that the learner typed in an
 * exercise: the log has none.
 */
export interface ContextLine {
  kind: 'level' | 'course' | 'word' | 'miss' | 'rule' | 'anchor';
  text: string;
  /** Higher stays longer when the budget is small. The anchor's own facts are 100. */
  weight: number;
}

export interface LearnerCard {
  lang: Lang;
  explainIn: ExplainLang;
  level: TutorLevel;
  lines: ContextLine[];
}

/** Reads only. Owner: TUTOR. It takes the same store ports as the planner (app/lib/tutor/today/ports.ts). */
export type ReadLearnerCard = (anchor: TutorAnchor, now: number) => Promise<LearnerCard>;

/** About three letters make a token in these four languages. Too high a count only cuts the card earlier. */
export const LETTERS_PER_TOKEN = 3;

/** The lines that fit the budget of the class, the heaviest first, in the order they were given. */
export function packContext(card: LearnerCard, budgetTokens: number): string[] {
  const byWeight = card.lines.map((line, index) => ({ line, index })).toSorted((a, b) => b.line.weight - a.line.weight || a.index - b.index);
  const kept: { line: ContextLine; index: number }[] = [];
  let letters = 0;
  for (const entry of byWeight) {
    const next = letters + entry.line.text.length + 1;
    if (next > budgetTokens * LETTERS_PER_TOKEN) continue;
    letters = next;
    kept.push(entry);
  }
  return kept.toSorted((a, b) => a.index - b.index).map((entry) => entry.line.text);
}

// ───────────────────────── what the tutor says ─────────────────────────

/** Who wrote a model text. Shown with every one of them, in the page and in a kept note. */
export interface ModelMark {
  model: string;
  /** Whom the words went to, as whereOf names it: "OpenRouter", "Ollama", "ai.example.org". null for 'device' and 'browser'. */
  name: string | null;
  /** Who made the model, where the provider passes the words on to them: "Anthropic" at OpenRouter. Else null. */
  maker: string | null;
  provider: ProviderId;
  place: Place;
  family: string;
  cls: ModelClass;
  /** For this move and this language (ask-table.ts). */
  standing: Standing;
}

/**
 * HOW A TEXT OF THE TUTOR IS WRITTEN, for both voices and for the sentences of 'onSentence'. Words of the learned
 * language stand in braces, and the part to look at between bars: "{okul|lar|} plural". It is the notation of the rule
 * cards. A model does not write it: code turns the quoted words of its answer into braces before anything leaves the
 * tutor, and drops lone braces and bars. A text without braces is drawn as it is.
 */
export type TutorBlock =
  /**
   * The written voice. 'from' names the source that the screen can link to. The forms of a word are one block per row,
   * and such a block begins with one form in braces. Any other block is a paragraph.
   */
  | {
      kind: 'written';
      from: 'word-list' | 'rule-card' | 'error-tag' | 'item-why' | 'sentence-bank' | 'course';
      text: string;
      /** The unit whose rule card this is about, for the link. null where there is none. */
      unitId: string | null;
    }
  | { kind: 'model'; text: string; mark: ModelMark };

/** What a move answers. The screen draws each case in another way, and none of them is an empty place. */
export type TutorAnswer<Value> =
  /** 'sources': the units of the course that the model was told about, for a link to each rule card. Only from 'ask'. */
  | { state: 'ok'; value: Value; mark: ModelMark; sources?: readonly { unitId: string }[] }
  /** A guard stopped the text, also at the second try. The written voice stays alone. */
  | { state: 'refused'; failure: GuardName }
  | { state: 'problem'; problem: AiProblem }
  /** AskStyle.offered is false. No row says so today (ruling L4-1). */
  | { state: 'not-offered'; cls: ModelClass }
  /** No model is set for the tutor. The screen shows the one line that leads to Settings. */
  | { state: 'no-model' };

export interface TutorModel {
  ref: ModelRef;
  provider: ProviderId;
  place: Place;
  /** As in ModelMark. */
  name: string | null;
  maker: string | null;
  /** The name the learner gave or we know: "Gemma 4 E4B", "Claude Sonnet 5.6". */
  label: string;
  cls: ModelClass;
  family: string;
}

/** The keys of the six sentences in the namespace "tutor". */
export type WhereKey = 'where.on-device' | 'where.in-browser' | 'where.on-computer' | 'where.on-network' | 'where.to-address' | 'where.to-provider';

export interface WhereLine {
  key: WhereKey;
  /**
   * The provider or the host, and the maker behind it. Empty where the sentence names nobody. The screen joins them
   * with Intl.ListFormat in the language of the interface and passes the result as "name".
   */
  names: string[];
}

/** The one plain sentence about where the words go (ruling R3). A pure function of the place, so no screen can write its own. */
export function whereOf(model: Pick<TutorModel, 'place' | 'name' | 'maker'>): WhereLine {
  const names = [model.name, model.maker].filter((name) => name !== null);
  switch (model.place) {
    case 'device':
      return { key: 'where.on-device', names: [] };
    case 'browser':
      return { key: 'where.in-browser', names: [] };
    case 'this-computer':
      return { key: 'where.on-computer', names };
    case 'home-network':
      return { key: 'where.on-network', names };
    case 'address':
      return { key: 'where.to-address', names };
    case 'cloud':
      return { key: 'where.to-provider', names };
  }
}

// ───────────────────────── the talk ─────────────────────────

export interface TalkTurn {
  /** null: the partner says nothing, 'aside' tells why. */
  line: string | null;
  aside: 'language-question' | 'off-scene' | null;
  ended: boolean;
}

/**
 * One other form of one line of the learner. Model text, checked by code. For every class of model the screen calls
 * it "Another way to say it" and never a mistake or a correction (ruling L4-1).
 */
export interface Suggestion {
  id: string;
  /** The place of the line in TutorTalk.lines(). The model answers with the number, code copies the text. */
  line: number;
  said: string;
  better: string;
  /** One sentence in the explanation language. null when the model gave none that passed. */
  note: string | null;
  /** From code, by the word diff of 'said' and 'better'. Never from the model. */
  changed: { from: string; to: string }[];
}

export interface TutorTalk {
  readonly mark: ModelMark;
  readonly opening: string;
  readonly maxTurns: number;
  prepare(signal?: AbortSignal): Promise<'ready' | AiProblem>;
  /** After a problem the same line can be sent again. */
  say(text: string, signal?: AbortSignal): Promise<{ state: 'ok'; turn: TalkTurn } | { state: 'problem'; problem: AiProblem }>;
  lines(): readonly TalkLine[];
  /** Ids of the goals of a scene whose phrase the learner has used. Empty for a free talk. */
  usedGoals(): ReadonlySet<string>;
  /** Asked once, after the talk, on a tap. At most MAX_SUGGESTIONS. */
  corrections(signal?: AbortSignal): Promise<TutorAnswer<Suggestion[]>>;
}

export const MAX_SUGGESTIONS = 5;
/** A correction keeps at least this share of the words of the line. Below it the guard says 'too-far'. */
export const MIN_SHARED_WORDS = 0.5;

// ───────────────────────── from a talk into practice ─────────────────────────

/** Made by the handler of the button "Practise this" and by nothing else. */
export interface LearnerConsent {
  readonly suggestionId: string;
  readonly tappedAt: number;
}

/**
 * The only way from a text of a model into practice. It writes ONE row of the collection 'items':
 * source 'tutor', context = the better line, contextForm = the changed word as it stands there, and the meaning
 * of that line from the translation engine, never from the model. The planner then asks it as an OPEN gap
 * (app/lib/tutor/own-words/context-gap.ts), so another right word is "not checked" and never a miss.
 * It writes no review event and no card.
 */
export type PracticeDoor = (input: { suggestion: Suggestion; lang: Lang; consent: LearnerConsent }) => Promise<PracticeResult>;

export type PracticeResult =
  | { state: 'added'; itemId: string }
  /** The row is there already: its context is now this line. */
  | { state: 'updated'; itemId: string }
  /** More than one word changed, or the line has more than 14 words: no gap can be cut. The line can be kept as a note. */
  | { state: 'no-gap' };

// ───────────────────────── the week ─────────────────────────

export const WEEK = { days: 7, minMisses: 3, maxTopics: 3, exercisesPerTopic: 3 } as const;

/** One thing the learner missed this week. Chosen by code from the review log, by the error tags and the units. */
export interface WeekTopic {
  unitId: string;
  /** The error tag that came up most, null when the misses have no name. */
  errorTag: string | null;
  misses: number;
  /** Exercises of the unit with this tag that the learner has seen least lately. They are the practice of the lesson. */
  exerciseIds: string[];
}

export interface WeekLesson {
  /** The learning week: Math.floor(learningDay / 7). */
  week: number;
  lang: Lang;
  topics: WeekTopic[];
}

/** Pure over the log. null: fewer than WEEK.minMisses misses, or no unit behind them. Owner: TUTOR. */
export type ReadWeek = (now: number) => Promise<WeekLesson | null>;

// ───────────────────────── the tutor ─────────────────────────

export interface AskOptions {
  /** null: the standing question of the anchor ("What should I know about this word?"). At most 300 characters. */
  question: string | null;
  /**
   * Earlier questions and answers about this anchor, oldest first. The screen holds them. The last two are sent, cut
   * to the budget, so that a follow-up is understood. A null question is the standing one.
   */
  before?: readonly { question: string | null; answer: string }[];
  /** Called with every whole sentence that passed the guards. Nothing reaches the screen before that. */
  onSentence?: (text: string) => void;
  signal?: AbortSignal;
}

export interface Tutor {
  /** null: no model is set, or its connection is gone. It loads nothing and asks nothing. */
  model(): Promise<TutorModel | null>;
  /** null: no capable model is set (checks advanced, then tutor, then fast). It loads nothing and asks nothing. */
  capableModel(): Promise<TutorModel | null>;
  /** What we know about a model from our tests, for the line under it. Also for the mark of a kept note. */
  infoOf(asked: { family: string; cls: ModelClass; move: TutorMove; lang: Lang }): InfoLine;
  /** The written voice for an anchor. Always answers, on every device, with no network. May be empty for 'free'. */
  written(anchor: TutorAnchor): Promise<TutorBlock[]>;
  /** The model voice for a word, a sentence, a rule, a miss or the week. */
  ask(anchor: Exclude<TutorAnchor, { kind: 'scene' | 'free' }>, options: AskOptions): Promise<TutorAnswer<string>>;
  /** The parts of a sentence matched with the parts of its translation, for every pair. [] when no part passed. */
  sentenceParts(anchor: Extract<TutorAnchor, { kind: 'sentence' }>, signal?: AbortSignal): Promise<TutorAnswer<SentenceNote[]>>;
  /** Two new sentences with one phrase of the learned language. */
  moreExamples(anchor: Extract<TutorAnchor, { kind: 'word' | 'sentence' }>, asked: { phrase: string; signal?: AbortSignal }): Promise<TutorAnswer<SentenceNote[]>>;
  /** A second translation beside the one of the engine. It never replaces it. 'isSame': the model found the same words. */
  secondTranslation(request: SecondRequest): Promise<TutorAnswer<{ text: string; isSame: boolean }>>;
  /** Verify the shown translation(s) against the source using the capable model. */
  checkTranslation(request: CheckTranslationRequest): Promise<TutorAnswer<CheckTranslationResult>>;
  /** Expand a word or phrase in the studied language with related items and examples. */
  exploreEntry(request: ExploreEntryRequest): Promise<TutorAnswer<ExploreEntryResult>>;
  /** "Could mine be right too?" The value is a note for the learner. The verdict of the checker stands. */
  secondLook(anchor: Extract<TutorAnchor, { kind: 'miss' }>, signal?: AbortSignal): Promise<TutorAnswer<{ couldBeRight: boolean; note: string }>>;
  /**
   * null: no model. A scene then keeps its written dialogue, and a free talk is not offered.
   * 'lines': the talk of a TutorDraft goes on after a reload. lines() then starts with them, usedGoals() counts them,
   * they count against maxTurns, and nothing is asked again for them.
   */
  openTalk(anchor: Extract<TutorAnchor, { kind: 'scene' | 'free' }>, goOn?: { lines: readonly TalkLine[] }): Promise<TutorTalk | null>;
  week: ReadWeek;
  /** The wish for the course maker, built by code from an anchor: language, level and the name of the rule. */
  courseWish(anchor: Extract<TutorAnchor, { kind: 'rule' | 'miss' | 'week' }>): Promise<{ request: string; lang: Lang; explainIn: ExplainLang; level: TutorLevel } | null>;
}

// ───────────────────────── what is kept ─────────────────────────

/**
 * The body of a DocumentRow of kind 'tutor-note': an answer or a talk that the learner chose to keep. It syncs
 * like every document, at most 60 KB. Nothing of the tutor is kept without the tap "Keep".
 */
export interface TutorNoteBody {
  schema: 1;
  anchor: Exclude<TutorAnchor, { kind: 'miss' }> | { kind: 'miss'; lang: Lang; itemKey: string; exerciseId: string; right: string };
  question: string | null;
  blocks: TutorBlock[];
  /** The rule cards that the model was told about, as in TutorAnswer. Notes from before this field have none. */
  sources?: readonly { unitId: string }[];
  /** Only for a talk. */
  talk: { lines: TalkLine[]; suggestions: Suggestion[] } | null;
}

/**
 * A talk that is under way, so that a reload does not lose it. A value of this device under TUTOR_DRAFT_KEY:
 * not one of KvValues, never synced, never in an export, gone when the talk ends, on sign-out and on Erase, and
 * never written into a database that is left over.
 */
export interface TutorDraft {
  anchor: Extract<TutorAnchor, { kind: 'scene' | 'free' }>;
  startedAt: number;
  lines: TalkLine[];
}

export const TUTOR_DRAFT_KEY = 'tutorDraft';

/** The one talk that is under way on this device. Owner: PRACTICE (app/lib/store/talk-draft.ts). */
export interface TalkDrafts {
  read(): Promise<TutorDraft | null>;
  write(draft: TutorDraft): Promise<void>;
  clear(): Promise<void>;
}

/** The kept answers and talks. Called by the handlers of "Keep" and of its undo, and by nothing else. Owner: TUTOR. */
export interface TutorNotes {
  keep(body: TutorNoteBody): Promise<{ id: string }>;
  remove(id: string): Promise<void>;
}

// ───────────────────────── speech in ─────────────────────────

/**
 * Dictation into the field of a talk, on the device only. The learner reads the text and may change it before it
 * is sent, so a wrong hearing is never judged. The one engine of this round is the browser's own recognition
 * with processLocally (desktop Chrome). A phone uses the microphone key of its keyboard, which needs nothing
 * from us. A second engine (a pack) fits behind this port.
 */
export interface SpeechIn {
  /** 'no': this browser has no on-device recognition, or the page may not use the microphone. */
  status(lang: Lang): Promise<'ready' | 'needs-download' | 'no'>;
  /** Call inside a tap. The browser fetches its language pack. */
  prepare(lang: Lang, opts?: { signal?: AbortSignal }): Promise<void>;
  /** Resolves with the final text when the learner stops, or the signal ends it. */
  listen(lang: Lang, opts: { signal: AbortSignal; onPartial?: (text: string) => void }): Promise<string>;
}
