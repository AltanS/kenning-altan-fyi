/**
 * Words that belong to no account any more.
 *
 * Most of the time the account that they came from was deleted. On a shared device they can be somebody
 * else's than the next reader's, so no account takes them over by itself. Each one is asked once, and the
 * database remembers which ones wanted to leave them.
 *
 * What a guest writes who never had an account is not left over. It goes to the first account, unasked.
 */
import { SYNC_COLLECTIONS } from '#app/lib/sync/wire';
import type { FoldCard } from '#app/lib/tutor/types';
import type { Clock } from './clock';
import { LEFT_OVER_DATABASE } from './databases';
import { ASIDE, type KenningDb, type QuarantinedRow, type Tally } from './db';
import { withPlace } from './history-limit';
import { parseKv, type KvKey } from './kv-values';
import { HIDDEN_KV } from './maker-keys';
import { addEvents, mergeRows } from './merge-rows';
import { readOwner } from './owner';
import type { RowCollection, StampRef } from './ports';
import { countForReader, type ReaderCounts } from './reader-counts';
import { fileTablesOf } from './restore';
import { refoldCard } from './review-log';
import {
  forNextAccount,
  isLive,
  LAST_SECOND,
  ROW_COLLECTIONS,
  secondsOf,
  toEvent,
  UNSENT,
  type AnyRow,
  type LiveRow,
  type SavedEvent,
  type SavedRow,
} from './saved-row';
import { StoreError } from './store-error';

/** The account is gone. The rows stay, and from now on they are left over. */
export async function letGo(db: KenningDb): Promise<void> {
  const synced = SYNC_COLLECTIONS.map((name) => db.table(name));
  await db.transaction('rw', [...synced, db.kv], async () => {
    for (const name of ROW_COLLECTIONS) {
      const table = db.synced(name);
      const rows = await table.toArray();
      // What the last account deleted is none of the next one's business: with an id made from content, the
      // tombstone would delete a row of that account.
      await table.bulkDelete(rows.filter((row) => !isLive(row)).map((row) => row.id));
      await table.bulkPut(rows.filter((row) => isLive(row)).map((row) => forNextAccount(row)));
    }
    await db.reviews.toCollection().modify((event) => {
      event.dirty = UNSENT;
      delete event.refused;
    });
    // The cursor and the pause belong to the account that is gone. The other sync values name their user.
    await db.kv.bulkDelete(['ownerUserId', 'syncCursor', 'syncPause']);
    // The keys, the wish and the talk of its reader are for nobody else.
    await db.kv.bulkDelete([HIDDEN_KV.makerRun, HIDDEN_KV.tutorDraft, HIDDEN_KV.oldKey]);
    await db.kv.where('key').startsWith(HIDDEN_KV.keyPrefix).delete();
    await db.kv.put({ key: 'leftOver', value: { leftBy: [] } });
    await db.kv.put({ key: 'wasLeft', value: true });
  });
}

/** What the reader is told about a database that is left over. */
export interface Remains extends ReaderCounts {
  /** False also when nothing is counted: practice can hold more than answers. */
  isEmpty: boolean;
  leftBy: readonly number[];
}

/** Every device has a profile, and it is nothing that somebody would miss. */
const MISSED = ROW_COLLECTIONS.filter((name) => name !== 'profile');

export async function readRemains(db: KenningDb): Promise<Remains> {
  const [events, record, ...tables] = await Promise.all([
    db.reviews.toArray(),
    db.kv.get('leftOver'),
    ...MISSED.map(async (collection) => (await db.synced(collection).toArray()).filter((row) => isLive(row)).map((row) => ({ collection, row }))),
  ]);
  const rows = tables.flat();
  return {
    ...countForReader({ rows, events }),
    isEmpty: rows.length + events.length === 0,
    leftBy: parseKv('leftOver', record?.value)?.leftBy ?? [],
  };
}

/** This account was asked, and leaves them. It is not asked again. */
export async function markLeft(db: KenningDb, userId: number): Promise<void> {
  await db.transaction('rw', db.kv, async () => {
    const record = await db.kv.get('leftOver');
    if (record === undefined) return;
    const { leftBy } = parseKv('leftOver', record.value) ?? { leftBy: [] };
    await db.kv.put({ key: 'leftOver', value: { leftBy: [...new Set([...leftBy, userId])] } });
  });
}

export interface TakeIn {
  /** The database of the account. */
  db: KenningDb;
  clock: Clock;
  fold: FoldCard;
  userId: number;
  /** The one that is left over. It is only read. */
  from: KenningDb;
}

/** What was read from a database that is left over, and which lookups of it had no place. */
export interface Arrived {
  rows: readonly { collection: RowCollection; live: readonly LiveRow<AnyRow>[] }[];
  events: readonly SavedEvent[];
  tallies: readonly SavedRow<Tally>[];
  aside: readonly QuarantinedRow[];
  noPlace: ReadonlySet<string>;
}

/**
 * Copies what is left over into the database of an account, as a whole or not at all. A second time changes
 * nothing. Where both have a row, the one of the account stays, and a note that loses its place is kept. A word
 * that the account once deleted comes back, because the reader asks for it now.
 */
export async function takeIn({ db, clock, fold, userId, from }: TakeIn): Promise<Arrived> {
  const content = await readAll(from);
  const takenIn = clock.isConfirmed() ? secondsOf(clock.now()) : LAST_SECOND;
  return db.transaction('rw', fileTablesOf(db), async () => {
    if ((await readOwner(db)) !== userId) {
      throw new StoreError({ kind: 'other-owner', message: 'The words of this page belong to another account than the one that takes more in.' });
    }
    const noPlace = await withoutPlace({ db, clock, rows: content.rows.find(({ collection }) => collection === 'history')?.live ?? [] });
    for (const { collection, live } of content.rows) {
      const placed = collection === 'history' ? live.filter((row) => !noPlace.has(row.id)) : live;
      await mergeRows({ db, clock, collection, rows: placed.map((row) => arriving({ row, takenIn })), from: 'left-over' });
    }
    await addEvents({ db, clock, fold, events: content.events.map((event) => toEvent(event)) });
    const known = await db.tallies().bulkGet(content.tallies.map((tally) => tally.id));
    await db.tallies().bulkPut(content.tallies.filter((_tally, index) => known[index] === undefined));
    await db.quarantine.bulkPut(content.aside.map((row) => ofNobody(row)));
    return { ...content, noPlace };
  });
}

/** `forNextAccount` once more, because a guest can have written here since the account was gone. */
function arriving({ row, takenIn }: { row: LiveRow<AnyRow>; takenIn: number }): LiveRow<AnyRow> {
  return { ...forNextAccount(row), takenIn };
}

/** The lookups that find the history of the account full. Those that it has already need no place. */
async function withoutPlace({ db, clock, rows }: { db: KenningDb; clock: Clock; rows: readonly LiveRow<AnyRow>[] }): Promise<ReadonlySet<string>> {
  const known = await db.rows('history').bulkGet(rows.map((row) => row.id));
  const entries = rows.filter((_row, index) => !isLive(known[index]));
  const placed = await withPlace({ table: db.rows('history'), clock, entries });
  return new Set(entries.flatMap(({ id }) => (placed.has(id) ? [] : [id])));
}

/** What the server of the old account sent is not from the server of this one. */
function ofNobody(row: QuarantinedRow): QuarantinedRow {
  const prefix = `${ASIDE.server}:`;
  return row.source.startsWith(prefix) ? { ...row, source: `${ASIDE.leftOver}:${row.source.slice(prefix.length)}` } : row;
}

async function readAll(from: KenningDb): Promise<Omit<Arrived, 'noPlace'>> {
  return from.transaction('r', from.tables, async () => {
    const rows = [];
    for (const collection of ROW_COLLECTIONS) {
      const saved = await from.synced(collection).toArray();
      rows.push({ collection, live: saved.filter((row) => isLive(row)) });
    }
    return { rows, events: await from.reviews.toArray(), tallies: await from.tallies().toArray(), aside: await from.quarantine.toArray() };
  });
}

export interface RemoveArrived {
  /** The database that is left over. */
  from: KenningDb;
  clock: Clock;
  fold: FoldCard;
  /** The account that has the words now. */
  userId: number;
  arrived: Arrived;
}

/**
 * Deletes what is in the account now, and nothing else. What another tab wrote in the meantime stays, and so do
 * the lookups that had no place. The database goes on being left over, so the reader is asked about what is
 * written into it later. About the lookups without a place this account is not asked again.
 */
export async function removeArrived({ from, clock, fold, userId, arrived }: RemoveArrived): Promise<void> {
  await from.transaction('rw', from.tables, async () => {
    for (const { collection, live } of arrived.rows) {
      const table = from.synced(collection);
      const placed = collection === 'history' ? live.filter((row) => !arrived.noPlace.has(row.id)) : live;
      const here = await table.bulkGet(placed.map((row) => row.id));
      await table.bulkDelete(placed.filter((row, index) => isSameVersion(row, here[index])).map((row) => row.id));
    }
    const tallies = await from.tallies().bulkGet(arrived.tallies.map((tally) => tally.id));
    await from.tallies().bulkDelete(arrived.tallies.filter((tally, index) => isSameVersion(tally, tallies[index])).map(({ id }) => id));
    // An answer never changes.
    await from.reviews.bulkDelete(arrived.events.map((event) => event.id));
    for (const itemKey of new Set(arrived.events.map((event) => event.itemKey))) await refoldCard({ db: from, clock, fold, itemKey });
    await from.quarantine.bulkDelete(arrived.aside.map(({ source, id }) => [source, id]));

    const left = await Promise.all(ROW_COLLECTIONS.map((name) => from.synced(name).filter((row) => isLive(row)).primaryKeys()));
    const ids = left.flat();
    const isOnlyWithoutPlace = ids.every((id) => arrived.noPlace.has(id)) && (await from.reviews.count()) === 0;
    if (ids.length > 0 && isOnlyWithoutPlace) await markLeft(from, userId);
  });
}

function isSameVersion(row: StampRef, other: StampRef | undefined): boolean {
  return other !== undefined && other.lamport === row.lamport && other.deviceId === row.deviceId;
}

/** They say nothing about the reader. Without the hashes, the words of the old build would come back. */
const KEPT: readonly KvKey[] = ['deviceId', 'legacyCopied', 'legacyErased'];

/**
 * Deletes everything in a database, and leaves it as new. Not the database itself: while another tab is
 * open the browser would refuse that, and the words would still be there.
 */
export async function emptyDatabase(db: KenningDb): Promise<void> {
  await db.transaction('rw', db.tables, async () => {
    for (const table of db.tables.filter(({ name }) => name !== db.kv.name)) await table.clear();
    await db.kv.where('key').noneOf(KEPT).delete();
    await db.kv.put({ key: 'wasLeft', value: true });
    // This one is never an account's. What a guest writes on its page is asked about too.
    if (db.name === LEFT_OVER_DATABASE) await db.kv.put({ key: 'leftOver', value: { leftBy: [] } });
  });
}
