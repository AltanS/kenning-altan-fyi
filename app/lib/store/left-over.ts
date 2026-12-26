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
import type { KenningDb } from './db';
import { parseKv, type KvKey } from './kv-values';
import { addEvents, mergeRows } from './merge-rows';
import { readOwner } from './owner';
import { wordOf } from './reader-counts';
import { fileTablesOf } from './restore';
import { forNextAccount, isLive, ROW_COLLECTIONS, toEvent, toStoredList, UNSENT } from './saved-row';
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
    await db.kv.put({ key: 'leftOver', value: { leftBy: [] } });
  });
}

/** What the reader is told about a database that is left over. */
export interface Remains {
  /** Different words that were looked up, saved or practised. */
  words: number;
  /** False also when there is no word: notes and lists can stand alone. */
  isEmpty: boolean;
  leftBy: readonly number[];
}

export async function readRemains(db: KenningDb): Promise<Remains> {
  const [history, favorites, listItems, items, lists, notes, documents, answers, record] = await Promise.all([
    db.rows('history').toArray(),
    db.rows('favorites').toArray(),
    db.rows('listItems').toArray(),
    db.rows('items').toArray(),
    db.rows('lists').toArray(),
    db.rows('notes').toArray(),
    db.rows('documents').toArray(),
    db.reviews.count(),
    db.kv.get('leftOver'),
  ]);
  const rows = [...toStoredList(history), ...toStoredList(favorites), ...toStoredList(listItems), ...toStoredList(items)];
  const words = new Set(rows.map((row) => wordOf(row))).size;
  const others = toStoredList(lists).length + toStoredList(notes).length + toStoredList(documents).length + answers;
  return { words, isEmpty: words + others === 0, leftBy: parseKv('leftOver', record?.value)?.leftBy ?? [] };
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

/**
 * Copies what is left over into the database of an account, as a whole or not at all. A second time changes
 * nothing. Where both have a row, the one of the account stays, and a note that loses its place is kept.
 */
export async function takeIn({ db, clock, fold, userId, from }: TakeIn): Promise<void> {
  const { rows, events, tallies, aside } = await readAll(from);
  await db.transaction('rw', fileTablesOf(db), async () => {
    if ((await readOwner(db)) !== userId) {
      throw new StoreError({ kind: 'other-owner', message: 'The words of this page belong to another account than the one that takes more in.' });
    }
    for (const { collection, live } of rows) await mergeRows({ db, clock, collection, rows: live, from: 'left-over' });
    await addEvents({ db, clock, fold, events });
    const known = await db.tallies().bulkGet(tallies.map((tally) => tally.id));
    await db.tallies().bulkPut(tallies.filter((_tally, index) => known[index] === undefined));
    await db.quarantine.bulkPut(aside);
  });
}

async function readAll(from: KenningDb) {
  return from.transaction('r', from.tables, async () => {
    const rows = [];
    for (const collection of ROW_COLLECTIONS) {
      const saved = await from.synced(collection).toArray();
      // Again, because a guest can have written here since the account was gone.
      rows.push({ collection, live: saved.filter((row) => isLive(row)).map((row) => forNextAccount(row)) });
    }
    const events = (await from.reviews.toArray()).map((event) => toEvent(event));
    return { rows, events, tallies: await from.tallies().toArray(), aside: await from.quarantine.toArray() };
  });
}

/** They say nothing about the reader. Without the fingerprint, the words of the old build would come back. */
const KEPT: readonly KvKey[] = ['deviceId', 'legacyFingerprint'];

/**
 * Deletes everything in a database, and leaves it as new. Not the database itself: while another tab is
 * open the browser would refuse that, and the words would still be there.
 */
export async function emptyDatabase(db: KenningDb): Promise<void> {
  await db.transaction('rw', db.tables, async () => {
    for (const table of db.tables.filter(({ name }) => name !== db.kv.name)) await table.clear();
    await db.kv.where('key').noneOf(KEPT).delete();
  });
}
