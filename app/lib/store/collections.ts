/**
 * The synced row collections on Dexie.
 *
 * Every write reads, stamps and writes in ONE transaction. Only Dexie calls may be awaited inside one:
 * IndexedDB commits as soon as a transaction has nothing to wait for. A read makes its Dexie call before
 * it awaits anything, so a live query sees which rows it touches. Every method is `async`, because Dexie
 * throws instead of rejecting when the browser has no IndexedDB.
 */
import { Dexie, type Table } from 'dexie';

import type { Clock } from './clock';
import { assertCourseFits } from './course-versions';
import type { KenningDb } from './db';
import { pruneHistory } from './history-limit';
import { keptCourse } from './kept-course';
import { holdsText, keepTexts, keptText, seenBefore } from './kept-text';
import { parseKv } from './kv-values';
import type { Collection, RowCollection, Rows, Store, WriteOptions } from './ports';
import {
  editBy,
  editedRow,
  indexFor,
  isLive,
  tombstoneOf,
  toStored,
  toStoredList,
  visible,
  type Edit,
  type LiveRow,
  type SavedRow,
} from './saved-row';
import { wellFormedText } from './well-formed';

export interface DexieContext {
  db: KenningDb;
  clock: Clock;
}

export function dexieRows(context: DexieContext): Store['rows'] {
  return {
    lists: listCollection(context),
    listItems: collection(context, 'listItems'),
    notes: collection(context, 'notes'),
    favorites: collection(context, 'favorites'),
    history: historyCollection(context),
    documents: collection(context, 'documents'),
    profile: collection(context, 'profile'),
    items: collection(context, 'items'),
  };
}

function collection<C extends RowCollection>(context: DexieContext, name: C): Collection<Rows[C]> {
  const { db } = context;
  const table = db.rows(name);
  return {
    // An id can be made from text, and `put` repairs that text.
    get: async (id) => toStored(await table.get(wellFormedText(id))),
    list: async () => toStoredList(await table.toArray()),
    where: async (field, value) => {
      const index = indexFor({ collection: name, field });
      // null is not a key, so no index holds it. Asking for the rows without a value reads the whole table.
      if (value === null) return toStoredList(await table.filter((row) => isLive(row) && row[field] === null).toArray());
      const isCompound = index !== field;
      const [from, to] = isCompound ? [[value, Dexie.minKey], [value, Dexie.maxKey]] : [value, value];
      return toStoredList(await table.where(index).between(from, to, true, true).toArray());
    },
    put: async (row, { over } = {}) => {
      const edit = await nextEdit(context);
      const saved = await db.transaction('rw', tablesOf({ db, name }), async () => writeRow({ db, name, row, edit, over }));
      return visible(saved);
    },
    remove: async (id, { over } = {}) => {
      const edit = await nextEdit(context);
      await db.transaction('rw', tablesOf({ db, name }), async () => entomb({ db, name, id: wellFormedText(id), edit, over }));
    },
  };
}

/** A text that loses its place goes to the notes, in the same transaction. */
function tablesOf({ db, name }: { db: KenningDb; name: RowCollection }): Table[] {
  return holdsText(name) ? [db.synced(name), db.synced('notes')] : [db.synced(name)];
}

/** Removing a list removes its items in the same transaction, so no half-deleted list can sync. */
function listCollection(context: DexieContext): Collection<Rows['lists']> {
  const { db } = context;
  return {
    ...collection(context, 'lists'),
    remove: async (asked) => {
      const id = wellFormedText(asked);
      const edit = await nextEdit(context);
      const items = db.rows('listItems');
      await db.transaction('rw', db.rows('lists'), items, async () => {
        const itemIds = await items.where('listId').equals(id).primaryKeys();
        await entomb({ db, name: 'lists', id, edit });
        for (const itemId of itemIds) await entomb({ db, name: 'listItems', id: itemId, edit });
      });
    },
  };
}

/** History is the one collection with a limit, kept on every write. */
function historyCollection(context: DexieContext): Collection<Rows['history']> {
  const { db } = context;
  const table = db.rows('history');
  return {
    ...collection(context, 'history'),
    put: async (row) => {
      const edit = await nextEdit(context);
      const saved = await db.transaction('rw', table, async () => {
        const written = await writeRow({ db, name: 'history', row, edit });
        await pruneHistory(table, context.clock);
        return written;
      });
      return visible(saved);
    },
  };
}

interface WriteIn<C extends RowCollection> extends WriteOptions<Rows[C]> {
  db: KenningDb;
  name: C;
  edit: Edit;
}

/** Call it inside a read-write transaction on {@link tablesOf}. */
async function writeRow<C extends RowCollection>({ db, name, row, edit, over }: WriteIn<C> & { row: Rows[C] }): Promise<LiveRow<Rows[C]>> {
  const table = db.rows(name);
  const current = await table.get(wellFormedText(row.id));
  const next = editedRow({ row, current, edit, seen: seenBefore({ collection: name, current, over }) });
  assertCourseFits({ row: next, current });
  await table.put(next);
  await keepLoser({ db, name, winner: next, loser: current });
  return next;
}

/** Call it like {@link writeRow}. A row that is missing or already deleted stays as it is. */
async function entomb<C extends RowCollection>({ db, name, id, edit, over }: WriteIn<C> & { id: string }): Promise<void> {
  const table = db.rows(name);
  const current = await table.get(id);
  if (!isLive(current)) return;
  const next = tombstoneOf({ id, current, edit, seen: seenBefore({ collection: name, current, over }) });
  await table.put(next);
  await keepLoser({ db, name, winner: next, loser: current });
}

interface Replaced<C extends RowCollection> {
  db: KenningDb;
  name: C;
  winner: SavedRow<Rows[C]>;
  loser: SavedRow<Rows[C]> | undefined;
}

async function keepLoser<C extends RowCollection>({ db, name, winner, loser }: Replaced<C>): Promise<void> {
  if (loser === undefined) return;
  const kept = keptText({ collection: name, winner, loser });
  if (kept !== null) await keepTexts(db, [kept]);
  const table = db.rows(name);
  const copy = keptCourse({ winner, loser });
  if (copy !== null && (await table.get(copy.id)) === undefined) await table.put(copy);
}

/** The device id never changes, so reading it before the transaction is safe and keeps `kv` out of the lock. */
async function nextEdit({ db, clock }: DexieContext): Promise<Edit> {
  const record = await db.kv.get('deviceId');
  const deviceId = parseKv('deviceId', record?.value);
  if (deviceId === undefined) throw new Error('The store has no device id, although creating it writes one.');
  return editBy({ deviceId, clock });
}
