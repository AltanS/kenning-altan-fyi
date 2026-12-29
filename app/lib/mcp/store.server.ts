/**
 * Request-scoped server-side Sync v2 store adapter over `sync_rows` and `pushRows`.
 *
 * Reads a learner's live rows in one SQL query, folds FSRS cards in memory with
 * `notAhead` protection, exposes a `PlannerStore` for `createPlanner`, and writes
 * review events or mutable rows back through `checkRows` + `pushRows` while
 * preserving sync invariants (`seen` chains, own-course `version`/`before`, and
 * `local` stripping).
 */
import { and, eq, inArray, sql } from 'drizzle-orm';
import { z } from 'zod';

import { jsonValueSchema, type JsonObject } from '#app/lib/json';
import type { Lang } from '#app/lib/lang';
import { contentName } from '#app/lib/own-course/copy';
import { courseOriginSchema, courseRowId, readCourse } from '#app/lib/own-course/course-row';
import { OWN_COURSE_KIND, type OwnCourse } from '#app/lib/own-course/format';
import { toUnit } from '#app/lib/own-course/to-unit';
import { holdsText } from '#app/lib/store/kept-text';
import {
  isNewer,
  type DocumentRow,
  type EntryRow,
  type FavoriteRow,
  type LanguageProfile,
  type LearnerItem,
  type PersonProfile,
  type ProfileRow,
  type RowCollection,
  type Rows,
  type Stamp,
  type Stored,
} from '#app/lib/store/ports';
import { isReadableRow, rowSchemas } from '#app/lib/store/row-schemas';
import { compareIds, isLive, secondsOf, visible } from '#app/lib/store/saved-row';
import { seenWith, type Version } from '#app/lib/store/seen';
import { wellFormedRow, wellFormedText } from '#app/lib/store/well-formed';
import { asLive, eventFromWire, eventToWire, rowFromWire, rowToWire } from '#app/lib/store/wire-rows';
import { SYNC_COLLECTIONS, type PushAnswer, type SeenVersions, type SyncCollection, type WireRow } from '#app/lib/sync/wire';
import { langOfKey } from '#app/lib/tutor/plan/item-key';
import { foldCard, liveEvents } from '#app/lib/tutor/schedule/fold';
import type { PlannerStore } from '#app/lib/tutor/today/ports';
import { DAY_MS, learningDay, type Card, type CoursePack, type ReviewEvent } from '#app/lib/tutor/types';
import { checkRows } from '#app/middleware/sync/push-body';
import { pushRows, type PushOutcome } from '#app/models/sync-rows.server';
import type { Database } from '#drizzle/database';
import { syncRows, type SelectSyncRow } from '#drizzle/schema';

const SNAPSHOT_COLLECTIONS = [
  'profile',
  'items',
  'favorites',
  'documents',
  'reviews',
] as const satisfies readonly SyncCollection[];

/** Matches `NAMES_KEPT` in `app/lib/own-course/shelf.ts`. */
const OWN_COURSE_NAMES_KEPT = 40;
const DEFAULT_WEAK_TAG_DAYS = 14;

const jsonObjectSchema = z.record(z.string(), jsonValueSchema);
const beforeListSchema = z.array(z.string());
const sentRowSchema = z.looseObject({ c: z.enum(SYNC_COLLECTIONS), id: z.string() });

export interface OwnCourseEntry {
  row: Stored<DocumentRow>;
  course: OwnCourse;
}

export interface WeakErrorTag {
  tag: string;
  count: number;
  lastAt: number;
}

export interface UserSnapshot {
  plannerStore: PlannerStore;
  profiles: Stored<ProfileRow>[];
  items: Stored<LearnerItem>[];
  favorites: Stored<FavoriteRow>[];
  documents: Stored<DocumentRow>[];
  reviews: ReviewEvent[];
  cards: Map<string, Card>;
  personProfile(): Stored<PersonProfile> | null;
  languageProfile(lang: Lang): Stored<LanguageProfile> | null;
  ownCourses(lang?: Lang): OwnCourseEntry[];
  ownCourseById(courseId: string): OwnCourseEntry | null;
  ownPartsFor(lang: Lang): Pick<CoursePack, 'units' | 'tags'>;
  weakErrorTags(lang: Lang, days?: number): WeakErrorTag[];
}

export interface SnapshotWireInput {
  rows: readonly WireRow[];
  now?: number;
  offsetMinutes?: number;
  getHistory?: (id: string) => Promise<Stored<EntryRow> | null>;
}

export interface ExistingSyncRow {
  lamport: number;
  deviceId: string;
  deleted: boolean;
  payload: JsonObject | null;
  seen: SeenVersions | null;
}

export interface AppendReviewEventsInput {
  userId: number;
  deviceId: string;
  events: readonly ReviewEvent[];
  now?: number;
}

export interface AppendReviewEventsResult {
  outcome: PushOutcome;
  rejected: PushAnswer['rejected'];
  cards: Map<string, Card | null>;
}

export interface UpsertMutableRowInput<C extends RowCollection> {
  userId: number;
  deviceId: string;
  collection: C;
  row: Rows[C];
  now?: number;
}

export interface PreparedMutableWireRow {
  wire: WireRow;
  lamport: number;
}

export interface UpsertMutableRowResult {
  outcome: PushOutcome;
  rejected: PushAnswer['rejected'];
  lamport: number;
}

function selectRowToWire(row: SelectSyncRow): WireRow {
  const head = {
    c: row.collection,
    id: row.rowId,
    l: row.lamport,
    d: row.deviceId,
    u: row.rowUpdatedAt,
  };
  if (row.deleted || row.payload === null) {
    const wire: WireRow = { ...head, del: true, p: null };
    if (row.seen !== null) wire.s = row.seen;
    return wire;
  }
  const wire: WireRow = { ...head, del: false, p: row.payload };
  if (row.seen !== null) wire.s = row.seen;
  return wire;
}

function parseTypedRow<C extends RowCollection>(
  collection: C,
  wire: WireRow,
  schema: z.ZodType<Rows[C]>,
): Stored<Rows[C]> | null {
  const saved = rowFromWire(wire);
  if (!isLive(saved)) return null;
  if (!isReadableRow({ collection, row: saved })) return null;
  const parsed = schema.safeParse(visible(saved));
  if (!parsed.success) return null;
  const stamp: Stamp & { refused?: string } = {
    lamport: saved.lamport,
    deviceId: saved.deviceId,
    updatedAt: saved.updatedAt,
    deleted: false,
  };
  return { ...parsed.data, ...stamp };
}

function keepNewestRow<T extends { id: string }>(table: Map<string, Stored<T>>, next: Stored<T>): void {
  const prev = table.get(next.id);
  if (prev !== undefined && !isNewer(next, prev)) return;
  table.set(next.id, next);
}

function compareLogOrder(a: ReviewEvent, b: ReviewEvent): number {
  return a.at - b.at || compareIds(a.id, b.id);
}

function compareDueOrder(a: Card, b: Card): number {
  return a.dueDay - b.dueDay || compareIds(a.itemKey, b.itemKey);
}

/**
 * Mirrors `isAhead` / `notAhead` from `app/lib/store/review-log.ts` for a confirmed
 * server clock: events stamped past tomorrow count on the last plausible day so
 * every device and the server fold the same card.
 */
function isEventAhead(event: ReviewEvent, now: number, offsetMinutes: number): boolean {
  return event.at > now + DAY_MS || event.day > learningDay(now, offsetMinutes) + 1;
}

function notAhead(events: readonly ReviewEvent[], now: number, offsetMinutes = 0): readonly ReviewEvent[] {
  const possible = events.filter((event) => !isEventAhead(event, now, offsetMinutes));
  if (possible.length === events.length) return events;
  const day = Math.max(0, ...possible.map((event) => event.day));
  return events.map((event) => (isEventAhead(event, now, offsetMinutes) ? { ...event, day } : event));
}

function parseOwnCourseEntry(row: Stored<DocumentRow>): OwnCourseEntry | null {
  if (row.kind !== OWN_COURSE_KIND) return null;
  const read = readCourse(row.body);
  const origin = courseOriginSchema.safeParse(row.origin);
  if (!read.ok || !origin.success) return null;
  return { row, course: read.course };
}

/** Pure snapshot builder over Sync v2 wire rows. Used both by `loadUserSnapshot` and unit tests. */
export function buildSnapshotFromWireRows({
  rows,
  now = Date.now(),
  offsetMinutes = 0,
  getHistory,
}: SnapshotWireInput): UserSnapshot {
  const profileMap = new Map<string, Stored<ProfileRow>>();
  const itemMap = new Map<string, Stored<LearnerItem>>();
  const favoriteMap = new Map<string, Stored<FavoriteRow>>();
  const documentMap = new Map<string, Stored<DocumentRow>>();
  const inlineHistoryMap = new Map<string, Stored<EntryRow>>();
  const reviewMap = new Map<string, ReviewEvent>();

  for (const wire of rows) {
    if (wire.del) continue;
    switch (wire.c) {
      case 'profile': {
        const parsed = parseTypedRow('profile', wire, rowSchemas.profile);
        if (parsed !== null) keepNewestRow(profileMap, parsed);
        break;
      }
      case 'items': {
        const parsed = parseTypedRow('items', wire, rowSchemas.items);
        if (parsed !== null) keepNewestRow(itemMap, parsed);
        break;
      }
      case 'favorites': {
        const parsed = parseTypedRow('favorites', wire, rowSchemas.favorites);
        if (parsed !== null) keepNewestRow(favoriteMap, parsed);
        break;
      }
      case 'documents': {
        const parsed = parseTypedRow('documents', wire, rowSchemas.documents);
        if (parsed !== null) keepNewestRow(documentMap, parsed);
        break;
      }
      case 'history': {
        const parsed = parseTypedRow('history', wire, rowSchemas.history);
        if (parsed !== null) keepNewestRow(inlineHistoryMap, parsed);
        break;
      }
      case 'reviews': {
        const event = eventFromWire(wire);
        if (event !== null) reviewMap.set(event.id, event);
        break;
      }
      default:
        break;
    }
  }

  const profiles = [...profileMap.values()].toSorted((a, b) => compareIds(a.id, b.id));
  const items = [...itemMap.values()].toSorted((a, b) => compareIds(a.id, b.id));
  const favorites = [...favoriteMap.values()].toSorted((a, b) => compareIds(a.id, b.id));
  const documents = [...documentMap.values()].toSorted((a, b) => compareIds(a.id, b.id));
  const reviews = [...reviewMap.values()].toSorted(compareLogOrder);

  const reviewsByItem = new Map<string, ReviewEvent[]>();
  for (const event of reviews) {
    const bucket = reviewsByItem.get(event.itemKey);
    if (bucket === undefined) {
      reviewsByItem.set(event.itemKey, [event]);
      continue;
    }
    bucket.push(event);
  }

  const cards = new Map<string, Card>();
  for (const [itemKey, itemEvents] of reviewsByItem) {
    const card = foldCard(itemKey, notAhead(itemEvents, now, offsetMinutes));
    if (card !== null) cards.set(itemKey, card);
  }

  const historyGet = async (id: string): Promise<Stored<EntryRow> | null> => {
    if (getHistory !== undefined) return getHistory(id);
    return inlineHistoryMap.get(id) ?? null;
  };

  const plannerStore: PlannerStore = {
    rows: {
      profile: { list: async () => [...profiles] },
      items: { list: async () => [...items] },
      favorites: { list: async () => [...favorites] },
      history: { get: historyGet },
    },
    reviews: {
      recent: async (limit) => reviews.toReversed().slice(0, limit),
      since: async (time) => reviews.filter((event) => event.at >= time),
      forItem: async (itemKey) => [...(reviewsByItem.get(itemKey) ?? [])],
    },
    cards: {
      due: async (day, limit) =>
        [...cards.values()]
          .filter((card) => card.dueDay <= day)
          .toSorted(compareDueOrder)
          .slice(0, limit),
      upcoming: async (fromDay, toDay) =>
        [...cards.values()]
          .filter((card) => card.dueDay >= fromDay && card.dueDay <= toDay)
          .toSorted(compareDueOrder),
      getMany: async (itemKeys) => itemKeys.map((itemKey) => cards.get(itemKey) ?? null),
    },
    kv: {
      get: async () => undefined,
    },
  };

  function ownCourses(lang?: Lang): OwnCourseEntry[] {
    return documents
      .toSorted((a, b) => b.at - a.at || compareIds(a.id, b.id))
      .flatMap((row) => {
        const parsed = parseOwnCourseEntry(row);
        if (parsed === null) return [];
        return lang === undefined || parsed.course.lang === lang ? [parsed] : [];
      });
  }

  return {
    plannerStore,
    profiles,
    items,
    favorites,
    documents,
    reviews,
    cards,
    personProfile: () => profiles.find((row): row is Stored<PersonProfile> => row.kind === 'person') ?? null,
    languageProfile: (lang) =>
      profiles.find((row): row is Stored<LanguageProfile> => row.kind === 'language' && row.id === lang) ?? null,
    ownCourses,
    ownCourseById: (courseId) =>
      ownCourses().find(({ course, row }) => course.id === courseId || row.id === courseRowId(courseId)) ?? null,
    ownPartsFor: (lang) => {
      const courses = ownCourses(lang).map(({ course }) => course);
      const parts = courses.flatMap((course) => course.parts.map((part) => toUnit(course, part)));
      return { units: parts.map(({ unit }) => unit), tags: parts.flatMap(({ tags }) => tags) };
    },
    weakErrorTags: (lang, days = DEFAULT_WEAK_TAG_DAYS) => {
      if (days <= 0) return [];
      const cutoff = now - days * DAY_MS;
      const counts = new Map<string, { count: number; lastAt: number }>();
      for (const event of liveEvents(reviews)) {
        if (event.kind !== 'answer' || event.retry) continue;
        if (event.errorTag === undefined || event.errorTag === '') continue;
        if (event.at < cutoff || langOfKey(event.itemKey) !== lang) continue;
        const prev = counts.get(event.errorTag);
        if (prev === undefined) {
          counts.set(event.errorTag, { count: 1, lastAt: event.at });
          continue;
        }
        counts.set(event.errorTag, { count: prev.count + 1, lastAt: Math.max(prev.lastAt, event.at) });
      }
      return [...counts.entries()]
        .map(([tag, { count, lastAt }]) => ({ tag, count, lastAt }))
        .toSorted((a, b) => b.count - a.count || b.lastAt - a.lastAt || compareIds(a.tag, b.tag));
    },
  };
}

/** Loads a learner's live Sync v2 snapshot in one SQL query, with lazy PK lookup for `history`. */
export async function loadUserSnapshot(db: Database, userId: number, now = Date.now()): Promise<UserSnapshot> {
  const dbRows = await db
    .select()
    .from(syncRows)
    .where(
      and(
        eq(syncRows.userId, userId),
        eq(syncRows.deleted, false),
        inArray(syncRows.collection, [...SNAPSHOT_COLLECTIONS]),
      ),
    );

  const historyCache = new Map<string, Stored<EntryRow> | null>();
  const getHistory = async (id: string): Promise<Stored<EntryRow> | null> => {
    if (historyCache.has(id)) return historyCache.get(id) ?? null;
    const [found] = await db
      .select()
      .from(syncRows)
      .where(and(eq(syncRows.userId, userId), eq(syncRows.collection, 'history'), eq(syncRows.rowId, id)))
      .limit(1);
    const parsed =
      found === undefined || found.deleted || found.payload === null
        ? null
        : parseTypedRow('history', selectRowToWire(found), rowSchemas.history);
    historyCache.set(id, parsed);
    return parsed;
  };

  return buildSnapshotFromWireRows({
    rows: dbRows.map(selectRowToWire),
    now,
    getHistory,
  });
}

/** Appends review events via `checkRows` + `pushRows`, then returns freshly folded cards for affected keys. */
export async function appendReviewEvents(
  db: Database,
  input: AppendReviewEventsInput,
): Promise<AppendReviewEventsResult> {
  const now = input.now ?? Date.now();
  const wireRows = input.events.map((event) => {
    const repaired = wellFormedRow(event);
    const deviceId = repaired.deviceId.trim() === '' ? input.deviceId : repaired.deviceId;
    return eventToWire({ ...repaired, deviceId });
  });

  const { accepted, rejected } = checkRows(wireRows.map((row) => sentRowSchema.parse(row)));
  const outcome = await pushRows(db, { userId: input.userId, epoch: null, rows: accepted });
  const cards = new Map<string, Card | null>();

  if (outcome.state !== 'applied' || accepted.length === 0) {
    return { outcome, rejected, cards };
  }

  const affectedKeys = [
    ...new Set(
      accepted.flatMap((row) => {
        const parsed = eventFromWire(row);
        return parsed === null ? [] : [parsed.itemKey];
      }),
    ),
  ];
  if (affectedKeys.length === 0) return { outcome, rejected, cards };

  const reviewRows = await db
    .select()
    .from(syncRows)
    .where(
      and(
        eq(syncRows.userId, input.userId),
        eq(syncRows.collection, 'reviews'),
        eq(syncRows.deleted, false),
        inArray(sql`${syncRows.payload}->>'itemKey'`, affectedKeys),
      ),
    );

  const byItem = new Map<string, ReviewEvent[]>();
  for (const dbRow of reviewRows) {
    const event = eventFromWire(selectRowToWire(dbRow));
    if (event === null) continue;
    const bucket = byItem.get(event.itemKey);
    if (bucket === undefined) {
      byItem.set(event.itemKey, [event]);
      continue;
    }
    bucket.push(event);
  }

  for (const itemKey of affectedKeys) {
    const events = (byItem.get(itemKey) ?? []).toSorted(compareLogOrder);
    cards.set(itemKey, foldCard(itemKey, notAhead(events, now)));
  }

  return { outcome, rejected, cards };
}

function prepareOwnCourseDocument(row: Rows[RowCollection], existing: ExistingSyncRow | null): DocumentRow | null {
  const parsed = rowSchemas.documents.safeParse(row);
  if (!parsed.success) return null;
  const doc = parsed.data;
  if (doc.kind !== OWN_COURSE_KIND) return doc;
  if (existing === null || existing.deleted || existing.payload === null) return doc;
  if (existing.payload.kind !== OWN_COURSE_KIND) return doc;

  const existingCourseRead = readCourse(existing.payload.body ?? null);
  const incomingCourseRead = readCourse(doc.body);
  if (!existingCourseRead.ok || !incomingCourseRead.ok) return doc;

  const existingCourse = existingCourseRead.course;
  const incomingCourse = incomingCourseRead.course;
  const nextVersion = Math.max(incomingCourse.version, existingCourse.version + 1);
  const nextCourse: OwnCourse =
    nextVersion === incomingCourse.version ? incomingCourse : { ...incomingCourse, version: nextVersion };
  const existingBefore = beforeListSchema.safeParse(existing.payload.before).data ?? [];
  const nextBefore = [...new Set([contentName(existingCourse), ...existingBefore, ...(doc.before ?? [])])].slice(
    0,
    OWN_COURSE_NAMES_KEPT,
  );
  return { ...doc, body: nextCourse, before: nextBefore };
}

function nextSeenForTextRow(collection: RowCollection, existing: ExistingSyncRow | null): SeenVersions | undefined {
  if (!holdsText(collection)) return undefined;
  if (existing === null) return {};
  const previous: Version =
    existing.seen === null
      ? { lamport: existing.lamport, deviceId: existing.deviceId }
      : { lamport: existing.lamport, deviceId: existing.deviceId, seen: existing.seen };
  return seenWith(previous);
}

/**
 * Pure row preparation for `upsertMutableRow`: bumps own-course `version`/`before`,
 * computes `seen` for `notes`/`listItems`, repairs text with `wellFormedRow`,
 * strips `local`, and stamps confirmed `lamport`.
 */
export function prepareMutableWireRow<C extends RowCollection>({
  collection,
  row,
  deviceId,
  now,
  existing,
}: {
  collection: C;
  row: Rows[C];
  deviceId: string;
  now: number;
  existing: ExistingSyncRow | null;
}): PreparedMutableWireRow {
  const prepared: Rows[RowCollection] =
    collection === 'documents' ? (prepareOwnCourseDocument(row, existing) ?? row) : row;
  const repaired = wellFormedRow(prepared);
  const content = jsonObjectSchema.parse(JSON.parse(JSON.stringify(repaired)));
  const lamport = Math.max((existing?.lamport ?? 0) + 1, secondsOf(now));
  const live = asLive({
    content,
    stamp: { id: repaired.id, lamport, deviceId, updatedAt: now },
  });
  const seen = nextSeenForTextRow(collection, existing);
  if (seen !== undefined) live.seen = seen;
  return { wire: rowToWire({ collection, row: live }), lamport };
}

async function readExistingSyncRow(
  db: Database,
  input: { userId: number; collection: RowCollection; rowId: string },
): Promise<ExistingSyncRow | null> {
  const [found] = await db
    .select({
      lamport: syncRows.lamport,
      deviceId: syncRows.deviceId,
      deleted: syncRows.deleted,
      payload: syncRows.payload,
      seen: syncRows.seen,
    })
    .from(syncRows)
    .where(
      and(
        eq(syncRows.userId, input.userId),
        eq(syncRows.collection, input.collection),
        eq(syncRows.rowId, input.rowId),
      ),
    )
    .limit(1);
  return found ?? null;
}

/**
 * Upserts a mutable Sync v2 row with server-confirmed lamport stamping, own-course
 * version/before continuity, `seen` tracking for text collections, and one retry
 * if a concurrent phone write races between read and push.
 */
export async function upsertMutableRow<C extends RowCollection>(
  db: Database,
  input: UpsertMutableRowInput<C>,
): Promise<UpsertMutableRowResult> {
  const now = input.now ?? Date.now();
  const rowId = wellFormedText(input.row.id);

  for (let attempt = 0; attempt < 2; attempt += 1) {
    const existing = await readExistingSyncRow(db, {
      userId: input.userId,
      collection: input.collection,
      rowId,
    });
    const { wire, lamport } = prepareMutableWireRow({
      collection: input.collection,
      row: input.row,
      deviceId: input.deviceId,
      now,
      existing,
    });
    const { accepted, rejected } = checkRows([sentRowSchema.parse(wire)]);
    const outcome = await pushRows(db, { userId: input.userId, epoch: null, rows: accepted });
    if (accepted.length === 0 || outcome.state !== 'applied') {
      return { outcome, rejected, lamport };
    }

    const racedBySeq = outcome.after === outcome.before;
    const storedAfter = racedBySeq
      ? null
      : await readExistingSyncRow(db, { userId: input.userId, collection: input.collection, rowId });
    const racedByStamp =
      storedAfter === null || storedAfter.lamport !== lamport || storedAfter.deviceId !== input.deviceId;
    if ((!racedBySeq && !racedByStamp) || attempt === 1) {
      return { outcome, rejected, lamport };
    }
  }

  throw new Error('upsertMutableRow loop ended unexpectedly');
}
