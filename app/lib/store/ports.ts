/**
 * CONTRACT 3 of 8. Target path in the app: app/lib/store/ports.ts
 * Owner after the fan-out: lead. The store owner proposes changes, the lead applies them.
 *
 * Base: design/O4/DESIGN.md sections 2 and 13 (the store that was run in the spike).
 * Changes against it, all from design/O1 section 11 (owner decision A) or from the engine of O3:
 *   1. `history` rows are O1's page entries: one row per looked-up text PER DAY. The id includes the day.
 *   2. A ninth synced collection, `items` (LearnerItem, O1): what the learner owns for practice.
 *   3. `profile` holds two row kinds, one per learned language and one for the person (ruling L2-13).
 *   4. Events and cards are the day-based types of app/lib/tutor/types.ts. The card index is `dueDay`.
 *
 * Dexie is imported only inside app/lib/store/. Every other module sees these ports.
 * Tests use the in-memory implementation app/lib/store/memory.ts, which the store owner ships with the real one.
 */
import type { JsonObject, JsonValue } from '#app/lib/json';
import type { DeviceTier, TranslationEngineId } from '#app/lib/ai/contracts';
import type { Connection, Probe, Roles } from '#app/lib/ai/model/port';
import type { ModelClass } from '#app/lib/ai/tutor/ask-table';
import type { ExplainLang, Lang } from '#app/lib/lang';
import type { CourseOrigin } from '#app/lib/own-course/course-row';
import type { Card, FoldCard, ReviewEvent, Size } from '#app/lib/tutor/types';

// ───────────────────────── stamps ─────────────────────────

/**
 * The newest edit wins. A local write sets the lamport to the seconds since 1970, and always at least to the
 * row's own value plus 1. The time is the one that the server confirmed (app/lib/store/clock.ts). Without
 * such a time the lamport only counts, and gets its time before the row is sent.
 * Greater wins: lamport first, then deviceId as text. `updatedAt` is for display and never decides.
 * The new store makes its own device id. The old build only counted, so copied rows get the seconds of their `updatedAt`.
 */
export interface Stamp {
  lamport: number;
  deviceId: string;
  updatedAt: number;
  deleted: boolean;
}

export interface StampRef {
  lamport: number;
  deviceId: string;
}

export function isNewer(a: StampRef, b: StampRef): boolean {
  return a.lamport > b.lamport || (a.lamport === b.lamport && a.deviceId > b.deviceId);
}

/** The stamp (0, 'legacy') marks a row that the server copied from an old table. Every device write beats it. */
export const LEGACY_DEVICE_ID = 'legacy';

/**
 * Text from an imported dictionary (ADR-0013). It never leaves the device:
 * the wire projection drops `local`, the export file drops it, and applying a
 * server row keeps the local value.
 */
export interface LocalOnly {
  translationSnapshot?: string;
  gloss?: string;
}

/** A live row as the store returns it. `refused` is set when the server rejected the row: "Only on this device". It counts as unsent. */
export type Stored<T> = T & Stamp & { refused?: string };

// ───────────────────────── rows ─────────────────────────

export interface ListRow {
  id: string;
  name: string;
  languagePair: string;
}

export interface ListItemRow {
  id: string;
  listId: string;
  /** A server headword id on rows from the old app, null on rows saved from a local answer. */
  headwordId: string | null;
  senseId: string | null;
  lemma: string;
  translationSnapshot: string;
  note: string;
  /** null on a copied row until the language is known. Filling it in is no edit: the row keeps its stamp, and every device does it for itself. */
  from: Lang | null;
  to: Lang | null;
  /** When it was saved, for "Newest first". Absent on rows of the old app: then `updatedAt` stands in. An edit keeps it. */
  addedAt?: number;
  local?: LocalOnly;
}

export interface NoteRow {
  id: string;
  headwordId: string | null;
  text: string;
  /** The history row this note belongs to, when it was written on an entry. */
  entryId?: string;
  /**
   * Set on a text that lost its place to a newer one from another device, and says where it stood.
   * `word` is the word of the list item. A note on an entry has `entryId` instead. The screen supplies the words around it.
   */
  keptFrom?: KeptFrom;
}

/** A type and not an interface, because a row that holds one is JSON. */
export type KeptFrom = { collection: 'notes' | 'listItems'; id: string; word: string | null };

export interface FavoriteRow {
  /** Old rows: "<headwordId>::<senseId>::<to>". New rows: favoriteId(). */
  id: string;
  headwordId: string | null;
  senseId: string | null;
  lemma: string;
  translationSnapshot: string;
  from: Lang;
  to: Lang;
  /** As on ListItemRow. */
  addedAt?: number;
  local?: LocalOnly;
}

export function favoriteId(input: { lemma: string; from: Lang; to: Lang }): string {
  return `f:${input.from}:${input.to}:${input.lemma}`;
}

/**
 * One thing the reader looked up on one day (O1 "Entry"). The same lookup again on the same day moves
 * the row up: same id, new `at`. On another day it is a new row. The id is entryId(), the same on every
 * device and on the server. The field names `query` and `translation` are those of today's rows.
 */
export interface EntryRow {
  id: string;
  /** The local calendar day, 'YYYY-MM-DD'. For a row copied from an old store: the UTC day of `at`. */
  day: string;
  at: number;
  query: string;
  from: Lang;
  to: Lang;
  /** The meaning the reader has marked, a concept id of the word list. A server headword id on rows from the old app, else null. */
  headwordId: string | null;
  /** The answer as it read. null while there is none. Never text from an imported dictionary. */
  translation: string | null;
  /** Absent on copied rows. */
  kind?: 'word' | 'sentence';
  /** What gave the answer: an engine, the word list, or the reader's imported dictionary. */
  answeredBy?: TranslationEngineId | 'list' | 'device';
  /** The English middle step of a pivot answer. */
  pivot?: string | null;
  local?: LocalOnly;
}

/** Device: at most this many rows or this many days. Pruning writes no tombstone. The server keeps the newest HISTORY_KEEP. */
export const HISTORY_KEEP = 2000;
export const HISTORY_MAX_AGE_DAYS = 365;

export type DocumentKind = 'explanation' | 'room' | 'sentence-notes' | 'own-course' | 'tutor-note';

/** Old explanations and the old room (copied by the server), what the reader kept of sentence notes and of the tutor, and own courses. */
export interface DocumentRow {
  /** "legacy:explanation:<ask id>", "legacy:room:<room id>", "own-course:<course id>", or a new random id. */
  id: string;
  kind: DocumentKind;
  at: number;
  title: string;
  from: Lang | null;
  to: Lang | null;
  /**
   * explanation: the old answer JSON. room: RoomContent. sentence-notes: SentenceNotesBody. own-course: OwnCourse.
   * tutor-note: TutorNoteBody (app/lib/ai/tutor/contracts.ts).
   * null: a question without an answer.
   */
  body: JsonValue | null;
  /**
   * On an own course, and only there: a `CourseOrigin`, or on a course of a newer app what that app knows. The
   * screens use app/lib/own-course/shelf.ts and never write such a row themselves.
   */
  origin?: CourseOrigin | JsonObject;
  /** On an own course: the names of the contents that this version was made from (own-course/copy.ts), the newest first. */
  before?: string[];
  entryId?: string;
  /** The model id, on text that a model wrote. */
  model?: string;
}

/** One row per learned language. The id is the language. */
export interface LanguageProfile {
  id: Lang;
  kind: 'language';
  /** The language the learner reads meanings in. Any of the other three. */
  glossLang: Lang;
  size: Size;
  /**
   * 'own' is the default: the plan holds the learner's own words only. No topic word and no course unit enters by itself.
   * 'course': set when the learner starts a unit, from the course list or from the one-line offer on the plan card.
   * Then units and topic words join. The course is a table of contents, not a path.
   */
  source: 'own' | 'course';
  /** The unit the learner started from. null while `source` is 'own'. */
  startUnit: string | null;
}

/** One row for the person. */
export interface PersonProfile {
  id: 'me';
  kind: 'person';
  activeLang: Lang | null;
  explainIn: ExplainLang;
  /** true: a looked-up word goes into practice by itself (O1, ruling L2-4). false: only stars count. */
  lookupsIn: boolean;
}

export type ProfileRow = LanguageProfile | PersonProfile;

/**
 * A word the learner owns for practice (O1 "LearnerItem"). Written when a single word is looked up,
 * when a word is opened in a sentence, on a star, on adding to a list, and for the terms of the old room.
 * A sentence lookup writes none. The saved-word collections (favorites, listItems) stay what the Notebook
 * shows. This row is what Practice reads, so clearing the pages does not clear what is in practice.
 * "Leave it out" is NOT a field here: it is a 'hide' mark in the review log (see MarkEvent).
 * Course skills and topic words have no row. Their origin follows from the item key.
 */
export interface LearnerItem {
  /** learnerItemId(): one row per word, language and gloss language. */
  id: string;
  lang: Lang;
  /** The dictionary form when it is known, else the form as it was looked up. */
  lemma: string;
  glossLang: Lang;
  /** The meaning the reader picked, else the first. The learner can edit it. Empty when it came from an imported dictionary. */
  gloss: string;
  glossSource: 'list' | 'device' | 'guess' | 'own';
  /** Set when word and meaning match a concept of the word list. Then the card key is conceptKey(), so "Schloss, castle" and "Schloss, lock" are two cards. */
  conceptId: string | null;
  /**
   * How it first came in. A star is read from `favorites` at plan time. 'tutor': the learner tapped "Practise this"
   * on a line of the tutor (PracticeDoor in app/lib/ai/tutor/contracts.ts).
   */
  source: 'looked-up' | 'opened' | 'starred' | 'list' | 'room' | 'tutor';
  /** The page entry it came from: "From your page, Tuesday". */
  entryId: string | null;
  /** The sentence the word was opened in. It becomes the gap exercise of the card. It syncs only with the learner's own rows. */
  context: string | null;
  contextGloss: string | null;
  /** The word exactly as it stands in `context` ("durağa" for durak). Without it the gap exercise needs the dictionary form in the sentence. null when there is no context. */
  contextForm: string | null;
  addedAt: number;
  /** On how many different days it was looked up, and when last. "Looked up twice" ranks before "looked up once". */
  lookups: number;
  lastLookupAt: number;
  local?: LocalOnly;
}

export function learnerItemId(input: { lang: Lang; lemma: string; glossLang: Lang }): string {
  return `i:${input.lang}:${input.glossLang}:${input.lemma}`;
}

/** A looked-up word that never got its turn drops out of the plan after this many days (O1). The row stays. A starred word never drops out. */
export const CANDIDATE_MAX_AGE_DAYS = 30;

/** The synced row collections. The review log is the tenth thing that syncs and has its own port. */
export interface Rows {
  lists: ListRow;
  listItems: ListItemRow;
  notes: NoteRow;
  favorites: FavoriteRow;
  history: EntryRow;
  documents: DocumentRow;
  profile: ProfileRow;
  items: LearnerItem;
}

export type RowCollection = keyof Rows;

// ───────────────────────── ports ─────────────────────────

/**
 * What stood on the screen when the reader began to write: the row as the store returned it, or null when there
 * was none. A field that stays open longer than a moment passes it. Another tab or a sync can have written
 * the same text since, and that text is then kept as a note of its own (app/lib/store/kept-text.ts). Absent:
 * the row as it stands at the moment of the write.
 * Only a collection that holds a text looks at it: notes and listItems.
 */
export interface WriteOptions<T> {
  over?: Stored<T> | null;
}

/**
 * Every write reads, stamps and writes in ONE transaction and marks the row dirty.
 * Deleted rows are not returned. A tombstone keeps no content: deleted text leaves the device.
 * `put` throws a StoreError for an own course that is no course, is too large, or is older than the one here.
 */
export interface Collection<T extends { id: string }> {
  get(id: string): Promise<Stored<T> | null>;
  list(): Promise<Stored<T>[]>;
  /** `field` must be an index of STORE_TABLES_V1. */
  where<K extends keyof T & string>(field: K, value: T[K]): Promise<Stored<T>[]>;
  put(row: T, options?: WriteOptions<T>): Promise<Stored<T>>;
  remove(id: string, options?: WriteOptions<T>): Promise<void>;
}

/** Insert-only. `append` writes the event and the folded card in one transaction and returns the card. */
export interface ReviewLog {
  append(event: ReviewEvent): Promise<Card | null>;
  /** The newest events first. For the plan and the end card. */
  recent(limit: number): Promise<ReviewEvent[]>;
  /** For statistics only. Never used to rebuild a card. */
  since(time: number): Promise<ReviewEvent[]>;
  /** Every event of one item. The fold sorts them by day, then time, then id. */
  forItem(itemKey: string): Promise<ReviewEvent[]>;
}

/** Read-only. A card is always the fold of the log. */
export interface Cards {
  /** Cards with dueDay at or before `day`. */
  due(day: number, limit: number): Promise<Card[]>;
  countDue(day: number): Promise<number>;
  /** Cards that fall due from `fromDay` to `toDay`, both included. For the load of the coming week. */
  upcoming(fromDay: number, toDay: number): Promise<Card[]>;
  get(itemKey: string): Promise<Card | null>;
  getMany(itemKeys: string[]): Promise<(Card | null)[]>;
}

/** Runs the query again when a row it read changes, in this tab or another. Returns the stop function. */
export interface Live {
  watch<T>(query: () => Promise<T>, onValue: (value: T) => void, onError?: (cause: unknown) => void): () => void;
}

/** The React side of Live, app/lib/store/use-live.ts. */
export type UseLive = <T>(query: () => Promise<T>, initial: T) => T;

export type PauseReason = 'expired' | 'other-account' | 'signed-out';

/** The values of the model layer (F4 CONTRACT 7 of 7). None of them holds a key: keys are not values at all (HIDDEN_KV in maker-keys.ts). */
export interface AiKvValues {
  /** The connections of this device. */
  aiConnections: Connection[];
  /** Which model does what. Absent until the learner or a first use sets one. */
  aiRoles: Roles;
  /** "Stay connected on this device". Absent means true (ruling R8). */
  aiStay: boolean;
  /** The most that one own course may cost, in dollars. Takes the place of `makerLimitUsd`. */
  aiCourseLimitUsd: number;
  /** What "Test" found, by "connectionId model". */
  aiProbes: Record<string, Probe>;
  /** The class that the learner chose for a model, by "connectionId model". */
  aiClass: Record<string, ModelClass>;
  /** The model file that the learner chose on this device, and the packs that failed here twice. */
  aiDeviceModel: { chosen: string | null; failed: string[] };
  /** The one offer line of the tutor. Takes the place of `modelOffer`. */
  tutorOffer: 'unseen' | 'refused' | 'accepted';
  /** The learning week whose lesson line the learner has closed. */
  weekLessonClosed: number;
}

/** Device-only values. None of them syncs. Theme and UI language are NOT here: they live in localStorage. */
export interface KvValues extends AiKvValues {
  deviceId: string;
  ownerUserId: number | null;
  /** Set when the words here are left over (app/lib/store/left-over.ts). `leftBy`: the accounts whose reader has chosen to leave them. */
  leftOver: { leftBy: number[] };
  syncPause: { reason: PauseReason; at: number } | null;
  syncCursor: { epoch: string | null; seq: number };
  /** In the first database of this browser: a short hash of every row of the old build that was copied (app/lib/store/migrate-legacy.ts). */
  legacyCopied: string[];
  /** Beside it: the ones that the reader has deleted since. An old tab can write them back. */
  legacyErased: string[];
  /** In the first database: an account was left here once, by a sign-out or because it ended. From then on nobody can say who writes in a tab of the old build. */
  wasLeft: boolean;
  blobMergedFor: { userId: number; version: number };
  carriedOverFor: number;
  sourceLanguage: Lang | 'detect';
  targetLanguage: Lang;
  lastExportAt: number;
  nudgeShownOn: string;
  tier: DeviceTier;
  /** The learning day on which the reader tapped "Not today" on the practice strip. */
  stripHiddenDay: number;
  /** "Show practice on the translate page" in Settings is off. */
  stripOff: boolean;
  /** Sentences translated on this device. The model offer line shows after five (ruling L2-11). */
  sentencesTranslated: number;
  wordTapped: boolean;
  /** This one and the three below go with the code that reads them, and forgetOldAiValues() deletes them (old-ai-values.ts). */
  modelOffer: 'unseen' | 'refused' | 'accepted';
  /** The two models that write the learner's own courses (app/lib/own-course/model-choice.ts). */
  makerModels: { advanced: string; fast: string };
  /** The most that one own course may cost, in dollars. */
  makerLimitUsd: number;
  /** "Stay connected on this device", as chosen before an account is connected. */
  makerStay: boolean;
}

export interface Kv {
  get<K extends keyof KvValues>(key: K): Promise<KvValues[K] | undefined>;
  set<K extends keyof KvValues>(key: K, value: KvValues[K]): Promise<void>;
}

/** Whose rows these are. Sign-out never wipes. `erase` is the only wipe. */
export interface Device {
  owner(): Promise<number | null>;
  /** Throws when another owner is set, and when the words here are left over. */
  adopt(userId: number): Promise<void>;
  /** The words here belong to no account any more: no owner, all rows dirty, marked as left over. The data stays. */
  detach(): Promise<void>;
  /** Whether no account may take over what is here by itself, because it came from an account that is gone. */
  isLeftOver(): Promise<boolean>;
  /** Changes that are only on this device: not sent yet, or refused by the server. */
  unsentCount(): Promise<number>;
  /** How many of them the server refused, and why. They are not sent again until the reader changes them. */
  refusedCount(): Promise<{ tooLong: number; unreadable: number }>;
  /** Other accounts that keep words in this browser, and how many of their changes are only here. */
  otherAccounts(): Promise<{ count: number; unsent: number }>;
  /** Deletes the stores of all accounts, the old TinyBase databases and the imported dictionary. Language packs stay. */
  erase(): Promise<void>;
}

export interface Store {
  rows: { [C in RowCollection]: Collection<Rows[C]> };
  reviews: ReviewLog;
  cards: Cards;
  kv: Kv;
  device: Device;
  live: Live;
}

/** The tutor owner hands in the fold. The store never imports the scheduler. */
export type OpenStore = (deps: { fold: FoldCard }) => Promise<Store>;

/**
 * The one Dexie schema of version 1. Later versions only add tables and indexes.
 * `STORE_NAME` is the first database of a browser. Each further account gets its own (app/lib/store/databases.ts).
 */
export const STORE_NAME = 'kenning';
export const STORE_TABLES_V1 = {
  lists: 'id, dirty',
  listItems: 'id, listId, headwordId, dirty',
  notes: 'id, headwordId, dirty',
  favorites: 'id, headwordId, dirty',
  history: 'id, at, dirty',
  documents: 'id, [kind+at], dirty',
  profile: 'id, dirty',
  items: 'id, lang, dirty',
  reviews: 'id, at, [itemKey+at], dirty',
  reviewState: 'id',
  cards: 'itemKey, dueDay',
  kv: 'key',
  quarantine: '[source+id]',
} as const;
