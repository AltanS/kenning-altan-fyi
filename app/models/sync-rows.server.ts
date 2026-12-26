/**
 * The rows of sync version 2: push, pull, and the one copy out of the old tables.
 *
 * THE ACCOUNT ROW IS THE LOCK. Every write takes `sync_users` FOR UPDATE first,
 * numbers its rows from `last_seq` and writes the counter back in the same
 * transaction. So the numbers of one account are committed in order, and a
 * reader that has seen number 40 has seen everything below it. Two devices of
 * one person wait for each other for some milliseconds. Two people never do.
 *
 * A PULL NEVER WRITES AND NEVER WAITS. Its transaction is read only, so Postgres
 * itself refuses a write there, and it is one snapshot, so the counter and the
 * rows it reports belong together.
 *
 * THE DATABASE IS A PARAMETER, NEVER AN IMPORT, as in the other models.
 *
 * WHAT ARRIVES HERE IS ALREADY CHECKED. `app/middleware/sync/push-body.ts` has
 * refused every row that Postgres would choke on.
 */
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { z } from 'zod';

import type { DictionaryDb } from '#app/lib/dictionary/queries.server';
import type { JsonObject } from '#app/lib/json';
import { isLang } from '#app/lib/lang';
import { entryId, utcDay } from '#app/lib/store/entry-id';
import { HISTORY_KEEP, LEGACY_DEVICE_ID } from '#app/lib/store/ports';
import {
  legacyExplanationId,
  legacyRoomId,
  SYNC_COLLECTIONS,
  SYNC_LIMITS,
  type CarryOverAnswer,
  type PullAnswer,
  type WirePayload,
  type WireRow,
} from '#app/lib/sync/wire';
import { rooms, searchHistory, syncBlobs, syncUsers, type SelectSyncUser } from '#drizzle/schema';

/** What a pulled row costs beside `payload_bytes`. A guess that only has to be large enough. */
const ROW_OVERHEAD_BYTES = 200;

/**
 * Where deletes stop. A delete frees the text, but it names one version more in `s`, and for a short text that
 * is longer. A reader with a full account must still be able to delete, so deletes have as much room again.
 */
const DELETE_BYTES = 2 * SYNC_LIMITS.accountBytes;

/** How much of the old tables is worth copying. The old screens showed no more. */
const LEGACY_LIMITS = { searches: 500, explanations: 500, rooms: 200 } as const;

export interface PushInput {
  userId: number;
  /** The server copy the device believes it talks to. `null` on its first contact. */
  epoch: string | null;
  rows: readonly WireRow[];
}

export type PushOutcome =
  | { state: 'applied'; epoch: string; before: number; after: number }
  | { state: 'epoch-changed'; epoch: string }
  | { state: 'account-full' };

/** Thrown inside the transaction, so that Postgres takes the whole batch back. */
class AccountFullError extends Error {}

/** Applies one batch, whole or not at all. A row that lost against a newer one is not an error. */
export async function pushRows(db: DictionaryDb, input: PushInput): Promise<PushOutcome> {
  try {
    return await db.transaction((tx) => applyBatch(tx, input));
  } catch (cause) {
    if (cause instanceof AccountFullError) return { state: 'account-full' };
    throw cause;
  }
}

async function applyBatch(tx: DictionaryDb, input: PushInput): Promise<PushOutcome> {
  const account = await lockAccount(tx, input.userId);
  // Committed, not rolled back: the epoch in this answer may be one this very
  // transaction created, and a device must not be told a name that is gone.
  if (input.epoch !== null && input.epoch !== account.epoch) {
    return { state: 'epoch-changed', epoch: account.epoch };
  }

  const rows = newestOfEach(input.rows);
  const { after, change } = await applyRows(tx, { account, rows });
  const byteLimit = rows.every((row) => row.del) ? DELETE_BYTES : SYNC_LIMITS.accountBytes;
  if (outgrowsLimit({ account, change, byteLimit })) throw new AccountFullError();
  await forgetOldSearches(tx, { userId: input.userId, rows });
  return { state: 'applied', epoch: account.epoch, before: account.lastSeq, after };
}

/**
 * Whether a counter that already stands at its limit would grow.
 *
 * MEASURED AFTER THE WRITE, NOT GUESSED FROM THE BATCH. A full account must still
 * take what makes it smaller, a delete or a shorter note, else its reader can
 * never get below the limit. What a row really changes depends on the row it
 * replaces and on the stamp that wins, and only the write knows both.
 */
function outgrowsLimit({ account, change, byteLimit }: { account: SelectSyncUser; change: Change; byteLimit: number }): boolean {
  const { accountRows } = SYNC_LIMITS;
  if (account.rowCount >= accountRows && change.rows > 0) return true;
  if (account.payloadBytes >= byteLimit && change.bytes > 0) return true;
  // Deleted rows have a limit of their own, or a script could store them forever.
  return account.tombstoneCount >= accountRows && change.tombstones > 0;
}

/** Reads and locks the account row, and creates it for an account that has never synced. */
async function lockAccount(tx: DictionaryDb, userId: number): Promise<SelectSyncUser> {
  await tx.insert(syncUsers).values({ userId }).onConflictDoNothing();
  const [account] = await tx.select().from(syncUsers).where(eq(syncUsers.userId, userId)).for('update');
  if (account === undefined) throw new Error('The sync account row is missing right after it was created');
  return account;
}

/** One INSERT may not touch a row twice, so a batch that names a row twice keeps its greatest stamp. */
function newestOfEach(rows: readonly WireRow[]): WireRow[] {
  const newest = new Map<string, WireRow>();
  for (const row of rows) {
    const key = `${row.c} ${row.id}`;
    const seen = newest.get(key);
    if (seen !== undefined && !isNewer(row, seen)) continue;
    newest.set(key, row);
  }
  return [...newest.values()];
}

function isNewer(row: WireRow, than: WireRow): boolean {
  return row.l > than.l || (row.l === than.l && row.d > than.d);
}

/** What a statement did to the account: live rows, deleted rows, and the bytes of `p` and `s`. */
const changeSchema = z.object({ rows: z.number(), tombstones: z.number(), bytes: z.number() });
type Change = z.infer<typeof changeSchema>;

const NO_CHANGE = { rows: 0, tombstones: 0, bytes: 0 } satisfies Change;

/**
 * Numbers the rows, writes them and brings the counters of the account along.
 *
 * Every row takes a number, also one that then loses against a newer stamp. A
 * gap is harmless. A number given out twice would not be.
 */
async function applyRows(
  tx: DictionaryDb,
  { account, rows }: { account: SelectSyncUser; rows: readonly WireRow[] },
): Promise<{ after: number; change: Change }> {
  if (rows.length === 0) return { after: account.lastSeq, change: NO_CHANGE };

  const { userId } = account;
  const after = account.lastSeq + rows.length;
  const written = await upsertRows(tx, { account, rows });
  const pruned = rows.some((row) => row.c === 'history') ? await pruneHistory(tx, userId) : NO_CHANGE;
  const change = {
    rows: written.rows - pruned.rows,
    tombstones: written.tombstones - pruned.tombstones,
    bytes: written.bytes - pruned.bytes,
  };
  await tx
    .update(syncUsers)
    .set({
      lastSeq: after,
      rowCount: account.rowCount + change.rows,
      tombstoneCount: account.tombstoneCount + change.tombstones,
      payloadBytes: account.payloadBytes + change.bytes,
      updatedAt: sql`now()`,
    })
    .where(eq(syncUsers.userId, userId));
  return { after, change };
}

/**
 * The last write wins, on `(lamport, device_id)` and never on a clock.
 *
 * The device ids are compared byte by byte (`COLLATE "C"`), because the devices
 * compare them that way too. With the collation of the database the server and a
 * phone could name different winners, and the two copies would never agree.
 */
async function upsertRows(
  tx: DictionaryDb,
  { account, rows }: { account: SelectSyncUser; rows: readonly WireRow[] },
): Promise<Change> {
  const batch = JSON.stringify(rows.map((row, index) => ({ ...row, ord: index + 1 })));
  const result = await tx.execute(sql`
    WITH incoming AS (
      SELECT ord, c, id, l, d, u, del, CASE WHEN del THEN NULL ELSE p END AS p, s
      FROM jsonb_to_recordset(${batch}::jsonb)
        AS r(ord int, c text, id text, l bigint, d text, u bigint, del boolean, p jsonb, s jsonb)
    ), old AS (
      SELECT s.collection, s.row_id, s.deleted, s.payload_bytes
      FROM sync_rows s
      JOIN incoming i ON s.user_id = ${account.userId} AND s.collection = i.c AND s.row_id = i.id
    ), applied AS (
      INSERT INTO sync_rows AS cur
        (user_id, collection, row_id, seq, lamport, device_id, row_updated_at, deleted, payload, payload_bytes, seen)
      SELECT ${account.userId}::int, c, id, ${account.lastSeq}::bigint + ord, l, d, u, del, p,
        coalesce(octet_length(p::text), 0) + coalesce(octet_length(s::text), 0), s
      FROM incoming
      ON CONFLICT (user_id, collection, row_id) DO UPDATE SET
        seq = excluded.seq, lamport = excluded.lamport, device_id = excluded.device_id,
        row_updated_at = excluded.row_updated_at, deleted = excluded.deleted,
        payload = excluded.payload, payload_bytes = excluded.payload_bytes, seen = excluded.seen,
        received_at = now()
      WHERE cur.collection <> 'reviews'
        AND (excluded.lamport > cur.lamport
          OR (excluded.lamport = cur.lamport AND excluded.device_id COLLATE "C" > cur.device_id COLLATE "C"))
      RETURNING collection, row_id, deleted, payload_bytes
    )
    SELECT (count(*) FILTER (WHERE NOT applied.deleted) - count(*) FILTER (WHERE NOT old.deleted))::int AS rows,
      (count(*) FILTER (WHERE applied.deleted) - count(*) FILTER (WHERE old.deleted))::int AS tombstones,
      coalesce(sum(applied.payload_bytes - coalesce(old.payload_bytes, 0)), 0)::float8 AS bytes
    FROM applied LEFT JOIN old ON old.collection = applied.collection AND old.row_id = applied.row_id
  `);
  return changeSchema.parse(result.rows[0]);
}

/**
 * Lookups are the one collection that grows without anybody deciding it, so the oldest go.
 *
 * Only living ones count, and only living ones go. A deleted lookup is what tells the other devices to
 * delete it too. Without it a phone that was away for a month would keep showing it.
 */
async function pruneHistory(tx: DictionaryDb, userId: number): Promise<Change> {
  const result = await tx.execute(sql`
    WITH gone AS (
      DELETE FROM sync_rows
      WHERE user_id = ${userId} AND collection = 'history' AND NOT deleted AND seq <= (
        SELECT seq FROM sync_rows WHERE user_id = ${userId} AND collection = 'history' AND NOT deleted
        ORDER BY seq DESC OFFSET ${HISTORY_KEEP} LIMIT 1)
      RETURNING payload_bytes)
    SELECT count(*)::int AS rows, 0 AS tombstones, coalesce(sum(payload_bytes), 0)::float8 AS bytes
    FROM gone
  `);
  return changeSchema.parse(result.rows[0]);
}

/**
 * A lookup the reader deletes also leaves the table of the old server log.
 *
 * It runs inside the push, so a delete made offline reaches the old table too.
 * Without it "deleted" would be true on the page and false in the database.
 */
async function forgetOldSearches(
  tx: DictionaryDb,
  { userId, rows }: { userId: number; rows: readonly WireRow[] },
): Promise<void> {
  const deleted = new Set(rows.filter((row) => row.c === 'history' && row.del).map((row) => row.id));
  if (deleted.size === 0) return;

  const old = await tx.select().from(searchHistory).where(eq(searchHistory.userId, userId));
  const entries = await Promise.all(old.map(async (search) => ({ id: search.id, entry: await oldSearchId(search) })));
  const gone = entries.filter(({ entry }) => deleted.has(entry)).map(({ id }) => id);
  if (gone.length === 0) return;
  await tx.delete(searchHistory).where(and(eq(searchHistory.userId, userId), inArray(searchHistory.id, gone)));
}

type OldSearch = typeof searchHistory.$inferSelect;

function oldSearchId({ at, fromLanguage, toLanguage, query }: OldSearch): Promise<string> {
  return entryId({ day: utcDay(at.getTime()), from: fromLanguage, to: toLanguage, query });
}

export interface PullInput {
  userId: number;
  since: number;
  epoch: string | null;
  limit: number;
  maxBytes: number;
}

export type PullOutcome = { state: 'page'; page: PullAnswer } | { state: 'epoch-changed'; epoch: string | null };

/** The next page of rows after `since`, in the order they were committed. */
export async function pullRows(db: DictionaryDb, input: PullInput): Promise<PullOutcome> {
  return db.transaction((tx) => readPage(tx, input), { isolationLevel: 'repeatable read', accessMode: 'read only' });
}

async function readPage(tx: DictionaryDb, input: PullInput): Promise<PullOutcome> {
  const { userId, since, epoch } = input;
  const [account] = await tx.select().from(syncUsers).where(eq(syncUsers.userId, userId));
  const [blob] = await tx
    .select({ version: syncBlobs.blobVersion })
    .from(syncBlobs)
    .where(eq(syncBlobs.userId, userId));
  const blobVersion = blob?.version ?? 0;

  if (account === undefined) {
    if (epoch !== null) return { state: 'epoch-changed', epoch: null };
    return { state: 'page', page: { epoch: null, rows: [], cursor: 0, more: false, blobVersion } };
  }
  // A cursor means nothing without the copy it was counted in, and a cursor from
  // the future means that this copy is older than the one the device knew.
  const isSameCopy = epoch === null ? since === 0 : epoch === account.epoch;
  if (!isSameCopy || since > account.lastSeq) return { state: 'epoch-changed', epoch: account.epoch };

  const rows = await readRows(tx, input);
  const cursor = rows.at(-1)?.seq ?? account.lastSeq;
  return {
    state: 'page',
    page: { epoch: account.epoch, rows, cursor, more: cursor < account.lastSeq && rows.length > 0, blobVersion },
  };
}

const seqAndHead = {
  seq: z.number(),
  c: z.enum(SYNC_COLLECTIONS),
  id: z.string(),
  l: z.number(),
  d: z.string(),
  u: z.number(),
  s: z.record(z.string(), z.array(z.number())).nullable(),
};

/** What the table holds, by its check constraint: a payload, or a tombstone without one. */
const storedRowSchema = z.discriminatedUnion('del', [
  z.object({ ...seqAndHead, del: z.literal(true), p: z.null() }),
  z.object({ ...seqAndHead, del: z.literal(false), p: z.custom<JsonObject>((value) => value instanceof Object) }),
]);

/** At least one row whatever its size, else a cursor could never pass it. */
async function readRows(
  tx: DictionaryDb,
  { userId, since, limit, maxBytes }: PullInput,
): Promise<PullAnswer['rows']> {
  const result = await tx.execute(sql`
    SELECT seq::float8 AS seq, collection AS c, row_id AS id, lamport::float8 AS l, device_id AS d,
      row_updated_at::float8 AS u, deleted AS del, payload AS p, seen AS s
    FROM (
      SELECT page.*, sum(payload_bytes + ${ROW_OVERHEAD_BYTES}::int) OVER (ORDER BY seq) AS running,
        row_number() OVER (ORDER BY seq) AS position
      FROM (
        SELECT * FROM sync_rows WHERE user_id = ${userId} AND seq > ${since} ORDER BY seq LIMIT ${limit}
      ) page
    ) sized
    WHERE running <= ${maxBytes} OR position = 1
    ORDER BY seq
  `);
  return z.array(storedRowSchema).parse(result.rows).map((row) => onWire(row));
}

/** `s` is absent when the writer did not say. An empty one says that there was nothing to see. */
function onWire({ s, ...row }: z.infer<typeof storedRowSchema>): PullAnswer['rows'][number] {
  return s === null ? row : { ...row, s };
}

/**
 * Copies what the old server tables hold for this reader, once.
 *
 * The stamp `(0, 'legacy')` loses against every write of a device, so it is safe
 * whatever the device did first. The old tables stay as they are, because an
 * open tab with the old build still reads them.
 */
export async function carryOver(db: DictionaryDb, userId: number): Promise<CarryOverAnswer> {
  return db.transaction(async (tx) => {
    const account = await lockAccount(tx, userId);
    if (account.carriedOverAt !== null) return { state: 'already', rows: 0 };

    // One after the other: they share the connection of this transaction.
    const searches = await oldSearches(tx, userId);
    const explanations = await oldExplanations(tx, userId);
    const oldRoomRows = await oldRooms(tx, userId);
    // Oldest first, so that the newest get the highest numbers and outlive the prune.
    const rows = [...searches, ...explanations, ...oldRoomRows].toSorted((a, b) => a.u - b.u);

    await applyRows(tx, { account, rows });
    await tx.update(syncUsers).set({ carriedOverAt: sql`now()` }).where(eq(syncUsers.userId, userId));
    return { state: 'copied', rows: rows.length };
  });
}

/**
 * Gives every account a new epoch, and returns how many there were.
 *
 * FOR A RESTORED DATABASE, AND FOR NOTHING ELSE. The counters go back with the
 * backup. A device whose cursor is ahead of them is told so by a pull. A device
 * that stayed behind them is not, and would skip every number that was given out
 * twice. A new epoch makes all of them start again from zero and send what they
 * have, which also brings back what was written after the backup.
 */
export async function rotateEpochs(db: DictionaryDb): Promise<number> {
  const rotated = await db
    .update(syncUsers)
    .set({ epoch: sql`gen_random_uuid()`, updatedAt: sql`now()` })
    .returning({ userId: syncUsers.userId });
  return rotated.length;
}

async function oldSearches(tx: DictionaryDb, userId: number): Promise<WireRow[]> {
  const old = await tx
    .select()
    .from(searchHistory)
    .where(eq(searchHistory.userId, userId))
    .orderBy(desc(searchHistory.at), desc(searchHistory.id))
    .limit(LEGACY_LIMITS.searches);

  const copied = new Map<string, WireRow>();
  for (const search of old) {
    const { fromLanguage: from, toLanguage: to, query, headwordId, translation } = search;
    if (!isLang(from) || !isLang(to)) continue;
    // Newest first, so a search that only differs in its spaces keeps the newer one.
    const id = await oldSearchId(search);
    if (copied.has(id)) continue;
    const at = search.at.getTime();
    const payload = { day: utcDay(at), at, query, from, to, headwordId, translation } satisfies WirePayload<'history'>;
    copied.set(id, legacyRow({ c: 'history', id, at, p: payload }));
  }
  return [...copied.values()];
}

const oldExplanationSchema = z.object({
  id: z.number(),
  question: z.string(),
  from: z.string(),
  to: z.string(),
  at: z.number(),
  answer: z.json(),
});

async function oldExplanations(tx: DictionaryDb, userId: number): Promise<WireRow[]> {
  const result = await tx.execute(sql`
    SELECT a.id, a.question, a.from_language AS "from", a.to_language AS "to", e.answer,
      round(extract(epoch FROM a.asked_at) * 1000)::float8 AS at
    FROM explanation_asks a
    LEFT JOIN LATERAL (
      SELECT x.answer FROM explanations x
      WHERE x.from_language_code = a.from_language AND x.to_language_code = a.to_language
        AND x.question_normalized = a.question_normalized AND x.status = 'ok'
      ORDER BY x.created_at DESC NULLS LAST LIMIT 1) e ON true
    WHERE a.user_id = ${userId}
    ORDER BY a.asked_at DESC LIMIT ${LEGACY_LIMITS.explanations}
  `);

  return z.array(oldExplanationSchema).parse(result.rows).map(({ id, at, question, from, to, answer }) => {
    const payload = {
      kind: 'explanation',
      at,
      title: question,
      from: isLang(from) ? from : null,
      to: isLang(to) ? to : null,
      body: answer,
    } satisfies WirePayload<'documents'>;
    return legacyRow({ c: 'documents', id: legacyExplanationId(id), at, p: payload });
  });
}

async function oldRooms(tx: DictionaryDb, userId: number): Promise<WireRow[]> {
  const old = await tx
    .select()
    .from(rooms)
    .where(and(eq(rooms.userId, userId), eq(rooms.status, 'ok')))
    .orderBy(desc(rooms.createdAt))
    .limit(LEGACY_LIMITS.rooms);

  return old.map((room) => {
    const at = room.createdAt.getTime();
    const payload = {
      kind: 'room',
      at,
      title: room.topic,
      from: isLang(room.termLanguageCode) ? room.termLanguageCode : null,
      to: isLang(room.glossLanguageCode) ? room.glossLanguageCode : null,
      body: room.content,
    } satisfies WirePayload<'documents'>;
    return legacyRow({ c: 'documents', id: legacyRoomId(room.id), at, p: payload });
  });
}

interface LegacyRow {
  c: 'history' | 'documents';
  id: string;
  at: number;
  p: JsonObject;
}

/** A copied row, with the stamp that loses against every write of a device. */
function legacyRow({ c, id, at, p }: LegacyRow): WireRow {
  return { c, id, l: 0, d: LEGACY_DEVICE_ID, u: at, del: false, p };
}
