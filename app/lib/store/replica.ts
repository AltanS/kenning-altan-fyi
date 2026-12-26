/**
 * What the sync client may do with the rows of this device. It moves rows and knows nothing of their content.
 *
 * Every write first checks whose rows these are, in its own transaction. So a sync that is still on its way
 * when the account changes writes nothing.
 */
import { z } from 'zod';

import { jsonValueSchema, type JsonValue } from '#app/lib/json';
import type { Lang } from '#app/lib/lang';
import { SYNC_COLLECTIONS, type PullAnswer, type PushAnswer, type SyncCollection, type WireRow } from '#app/lib/sync/wire';
import type { FoldCard } from '#app/lib/tutor/types';
import type { Clock } from './clock';
import type { KenningDb } from './db';
import { fillLanguages, headwordsWithoutLanguage } from './item-languages';
import { parseKv } from './kv-values';
import type { OldTables } from './legacy-file';
import { readOldRows } from './legacy-rows';
import { mergeRows, mergeServerEvents } from './merge-rows';
import { addOldRows, tablesOf } from './old-rows';
import { readOwner } from './owner';
import type { KvValues, RowCollection } from './ports';
import { isReadableRow } from './row-schemas';
import { dateEvents } from './review-log';
import { datedRow, isLive, REFUSED, ROW_COLLECTIONS, secondsOf, toStoredList, UNSENT, type AnyRow, type SavedRow } from './saved-row';
import { StoreError } from './store-error';
import { eventFromWire, eventToWire, rowFromWire, rowToWire, wireKey } from './wire-rows';

export type SyncCursor = KvValues['syncCursor'];

export interface Replica {
  cursor(): Promise<SyncCursor>;
  /** Once the server has said what time it is: gives the edits their time that this device could only count. */
  dateEdits(): Promise<void>;
  /** A page of the server and the cursor behind it, in one transaction. */
  applyPage(page: Pick<PullAnswer, 'epoch' | 'rows' | 'cursor'>): Promise<void>;
  /** The next rows to send, as many as fit. */
  unsent(batch: BatchOptions): Promise<WireRow[]>;
  /** What the server said to `sent`. A row that was edited in the meantime stays unsent. */
  settle(input: { sent: readonly WireRow[]; rejected: PushAnswer['rejected'] }): Promise<void>;
  /** Moves the cursor past the own rows, but only when no other device wrote in between. */
  advance(answer: Pick<PushAnswer, 'epoch' | 'before' | 'after'>): Promise<boolean>;
  /** The server has a new, empty store for this account: everything goes out again. */
  restart(): Promise<void>;
  /** The one document of the old build. An old tab or an old installed app still writes it. */
  mergeOldDocument(input: { version: number; document: JsonValue }): Promise<void>;
  /** Headword ids of list items whose language nobody knows yet. */
  headwordsWithoutLanguage(): Promise<string[]>;
  fillLanguages(languages: Readonly<Record<string, Lang>>): Promise<void>;
}

export interface BatchOptions {
  rows: number;
  bytes: number;
  /** Only rows that the reader deleted. A review is never deleted. */
  onlyDeletes?: boolean;
}

export interface ReplicaDeps {
  db: KenningDb;
  clock: Clock;
  fold: FoldCard;
  userId: number;
}

const START: SyncCursor = { epoch: null, seq: 0 };

export function dexieReplica({ db, clock, fold, userId }: ReplicaDeps): Replica {
  const synced = SYNC_COLLECTIONS.map((name) => db.table(name));

  async function assertOwner(): Promise<void> {
    const owner = await readOwner(db);
    if (owner === userId) return;
    throw new StoreError({ kind: 'other-owner', message: 'The rows on this device do not belong to the account that syncs.' });
  }

  async function readCursor(): Promise<SyncCursor> {
    const record = await db.kv.get('syncCursor');
    return parseKv('syncCursor', record?.value) ?? START;
  }

  return {
    cursor: readCursor,
    dateEdits: async () => {
      if (!clock.isConfirmed()) return;
      await db.transaction('rw', [...synced, db.cards, db.kv], async () => {
        await assertOwner();
        for (const collection of ROW_COLLECTIONS) {
          const table = db.synced(collection);
          const undated = await table.where('dirty').aboveOrEqual(UNSENT).filter((row) => row.undated !== undefined).toArray();
          await table.bulkPut(undated.map((row) => datedRow(row, clock)));
        }
        await dateEvents({ db, clock, fold });
      });
    },
    applyPage: ({ epoch, rows, cursor }) =>
      db.transaction('rw', [...synced, db.cards, db.kv, db.quarantine], async () => {
        await assertOwner();
        for (const collection of ROW_COLLECTIONS) await applyRows({ db, clock, collection, rows });
        await applyEvents({ db, clock, fold, rows });
        await db.kv.put({ key: 'syncCursor', value: { epoch, seq: cursor } });
      }),
    unsent: (options) => db.transaction('r', synced, async () => collectUnsent({ db, ...options })),
    settle: ({ sent, rejected }) =>
      db.transaction('rw', [...synced, db.kv], async () => {
        await assertOwner();
        const reasons = new Map(rejected.map((row) => [wireKey(row), row.reason]));
        for (const row of sent) await settleRow({ db, clock, row, reason: reasons.get(wireKey(row)) });
      }),
    advance: ({ epoch, before, after }) =>
      db.transaction('rw', db.kv, async () => {
        await assertOwner();
        const { seq } = await readCursor();
        if (seq !== before) return false;
        await db.kv.put({ key: 'syncCursor', value: { epoch, seq: after } });
        return true;
      }),
    restart: () =>
      db.transaction('rw', [...synced, db.kv], async () => {
        await assertOwner();
        // Also what the last server refused. The next one may have other limits.
        for (const table of synced) await table.toCollection().modify({ dirty: UNSENT, refused: undefined });
        await db.kv.put({ key: 'syncCursor', value: START });
      }),
    mergeOldDocument: async ({ version, document }) => {
      const record = await db.kv.get('deviceId');
      const deviceId = parseKv('deviceId', record?.value);
      if (deviceId === undefined) throw new Error('The store has no device id.');
      const tables = tablesOfDocument(document);
      const rows = await readOldRows({ tables: tables ?? new Map(), source: 'old-document', deviceId });
      await db.transaction('rw', tablesOf(db), async () => {
        await assertOwner();
        await addOldRows({ db, clock, rows, from: 'old-document' });
        // Kept, not thrown: a document that nobody can read must not stop the sync for good.
        if (tables === null) await db.quarantine.put({ source: 'old-document', id: String(version), text: JSON.stringify(document) });
        await fillLanguages({ db, clock, fold });
        await db.kv.put({ key: 'blobMergedFor', value: { userId, version } });
      });
    },
    headwordsWithoutLanguage: async () => headwordsWithoutLanguage(toStoredList(await db.rows('listItems').toArray())),
    fillLanguages: (languages) =>
      db.transaction('rw', tablesOf(db), async () => {
        await assertOwner();
        await fillLanguages({ db, clock, fold, languages });
      }),
  };
}

interface ApplyRows {
  db: KenningDb;
  clock: Clock;
  collection: RowCollection;
  rows: readonly WireRow[];
}

/** Call it inside a read-write transaction on every synced table and the quarantine. */
export async function applyRows({ db, clock, collection, rows }: ApplyRows): Promise<void> {
  const incoming = rows.filter((row) => row.c === collection).map((wire) => ({ wire, row: rowFromWire(wire) }));
  const readable = incoming.filter(({ row }) => !isLive(row) || isReadableRow({ collection, row }));
  const unreadable = incoming.filter((each) => !readable.includes(each)).map(({ wire }) => wire);
  await mergeRows({ db, clock, collection, rows: readable.map(({ row }) => row), from: 'server' });
  await setAside(db, unreadable);
}

type ApplyEvents = Omit<ApplyRows, 'collection'> & { fold: FoldCard };

/** The same, with the cards in the transaction too. */
export async function applyEvents({ db, clock, fold, rows }: ApplyEvents): Promise<void> {
  const incoming = rows.filter((row) => row.c === 'reviews').map((wire) => ({ wire, event: eventFromWire(wire) }));
  await mergeServerEvents({ db, clock, fold, events: incoming.flatMap(({ event }) => event ?? []) });
  await setAside(db, incoming.flatMap(({ wire, event }) => (event === null ? [wire] : [])));
}

/** A row that only a newer build can read. It stays on the server too, and each start tries it again (quarantine.ts). */
async function setAside(db: KenningDb, rows: readonly WireRow[]): Promise<void> {
  await db.quarantine.bulkPut(rows.map((row) => ({ source: `server:${row.c}`, id: row.id, text: JSON.stringify(row) })));
}

async function collectUnsent({ db, rows, bytes, onlyDeletes = false }: BatchOptions & { db: KenningDb }): Promise<WireRow[]> {
  const batch: WireRow[] = [];
  let size = 0;
  for (const collection of SYNC_COLLECTIONS) {
    for (const row of await unsentOf({ db, collection, limit: rows - batch.length, onlyDeletes })) {
      size += bytesOf(row);
      if (batch.length > 0 && size > bytes) return batch;
      batch.push(row);
    }
    if (batch.length >= rows) return batch;
  }
  return batch;
}

interface UnsentOf {
  db: KenningDb;
  collection: SyncCollection;
  limit: number;
  onlyDeletes: boolean;
}

async function unsentOf({ db, collection, limit, onlyDeletes }: UnsentOf): Promise<WireRow[]> {
  if (collection === 'reviews') {
    if (onlyDeletes) return [];
    const events = await db.reviews.where('dirty').equals(UNSENT).limit(limit).toArray();
    return events.map((event) => eventToWire(event));
  }
  const dirty = db.synced(collection).where('dirty').equals(UNSENT);
  const unsent = onlyDeletes ? dirty.filter((row) => !isLive(row)) : dirty;
  if (collection !== 'history') return (await unsent.limit(limit).toArray()).map((row) => rowToWire({ collection, row }));
  // The server keeps the entries that reached it last, so the oldest ones go first.
  const entries = await unsent.toArray();
  return entries
    .toSorted((a, b) => timeOf(a) - timeOf(b))
    .slice(0, limit)
    .map((row) => rowToWire({ collection, row }));
}

/** A deleted entry has no `at` any more. */
function timeOf(entry: SavedRow<AnyRow>): number {
  return isLive(entry) ? Number(entry.at) : entry.updatedAt;
}

export function bytesOf(row: WireRow): number {
  return new TextEncoder().encode(JSON.stringify(row)).length;
}

interface SettleRow {
  db: KenningDb;
  clock: Clock;
  row: WireRow;
  reason: string | undefined;
}

async function settleRow({ db, clock, row, reason }: SettleRow): Promise<void> {
  // `undefined` takes a field away, and with it the row out of the index of what the server does not have.
  if (row.c === 'reviews') {
    await db.reviews.update(row.id, reason === undefined ? { dirty: undefined } : { dirty: REFUSED, refused: reason });
    return;
  }
  const { c: collection } = row;
  const table = db.synced(collection);
  const mine = await table.get(row.id);
  if (mine === undefined || mine.lamport !== row.l || mine.deviceId !== row.d) return;
  await table.update(row.id, (saved) => {
    delete saved.dirty;
    // Its stamp is known elsewhere now, so it can no longer change.
    delete saved.undated;
    // Taken in while the clock was not confirmed. From here on a deletion on another device is a later one.
    if (saved.takenIn !== undefined) saved.takenIn = Math.min(saved.takenIn, secondsOf(clock.now()));
    if (reason === undefined || !isLive(saved)) return;
    saved.dirty = REFUSED;
    saved.refused = reason;
  });
}

const documentSchema = z.object({ payload: z.object({ snapshot: z.record(z.string(), z.array(jsonValueSchema)) }) });
const withId = z.object({ id: z.string() });

/** null when this is not the document that the old build writes. */
function tablesOfDocument(document: JsonValue): OldTables | null {
  const parsed = documentSchema.safeParse(document);
  if (!parsed.success) return null;
  const tables = Object.entries(parsed.data.payload.snapshot).map(([table, rows]) => {
    const texts = rows.map((row, index) => ({ id: withId.safeParse(row).data?.id ?? `#${index}`, text: JSON.stringify(row) }));
    return [table, texts] as const;
  });
  return new Map(tables);
}
