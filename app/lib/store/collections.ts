/**
 * The synced row collections on Dexie.
 *
 * Every write reads, stamps and writes in ONE transaction. Only Dexie calls may be awaited inside one:
 * IndexedDB commits as soon as a transaction has nothing to wait for. A read makes its Dexie call before
 * it awaits anything, so a live query sees which rows it touches. Every method is `async`, because Dexie
 * throws instead of rejecting when the browser has no IndexedDB.
 */
import { Dexie, type Table } from 'dexie';

import { DAY_MS } from '#app/lib/tutor/types';
import type { KenningDb } from './db';
import { parseKv } from './kv-values';
import { HISTORY_KEEP, HISTORY_MAX_AGE_DAYS, type Collection, type RowCollection, type Rows, type Store } from './ports';
import {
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

export interface DexieContext {
  db: KenningDb;
  now: () => number;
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
    get: async (id) => toStored(await table.get(id)),
    list: async () => toStoredList(await table.toArray()),
    where: async (field, value) => {
      const index = indexFor({ collection: name, field });
      // null is not a key, so no index holds it. Asking for the rows without a value reads the whole table.
      if (value === null) return toStoredList(await table.filter((row) => isLive(row) && row[field] === null).toArray());
      const isCompound = index !== field;
      const [from, to] = isCompound ? [[value, Dexie.minKey], [value, Dexie.maxKey]] : [value, value];
      return toStoredList(await table.where(index).between(from, to, true, true).toArray());
    },
    put: async (row) => {
      const edit = await nextEdit(context);
      const saved = await db.transaction('rw', table, () => writeRow({ table, row, edit }));
      return visible(saved);
    },
    remove: async (id) => {
      const edit = await nextEdit(context);
      await db.transaction('rw', table, () => entomb({ table, id, edit }));
    },
  };
}

/** Removing a list removes its items in the same transaction, so no half-deleted list can sync. */
function listCollection(context: DexieContext): Collection<Rows['lists']> {
  const { db } = context;
  return {
    ...collection(context, 'lists'),
    remove: async (id) => {
      const edit = await nextEdit(context);
      const lists = db.rows('lists');
      const items = db.rows('listItems');
      await db.transaction('rw', lists, items, async () => {
        const itemIds = await items.where('listId').equals(id).primaryKeys();
        await entomb({ table: lists, id, edit });
        for (const itemId of itemIds) await entomb({ table: items, id: itemId, edit });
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
        const written = await writeRow({ table, row, edit });
        await pruneHistory(table, edit.at);
        return written;
      });
      return visible(saved);
    },
  };
}

/** Pruned entries leave no tombstone: they are old, the reader did not delete them. */
async function pruneHistory(table: Table<SavedRow<Rows['history']>, string>, now: number): Promise<void> {
  await table.where('at').below(now - HISTORY_MAX_AGE_DAYS * DAY_MS).delete();
  // Tombstones have no `at`, so the index counts live entries only.
  const surplus = (await table.orderBy('at').count()) - HISTORY_KEEP;
  if (surplus > 0) await table.orderBy('at').limit(surplus).delete();
}

/** Call it inside a read-write transaction on `table`. */
async function writeRow<T extends { id: string }>({
  table,
  row,
  edit,
}: {
  table: Table<SavedRow<T>, string>;
  row: T;
  edit: Edit;
}): Promise<LiveRow<T>> {
  const next = editedRow({ row, current: await table.get(row.id), edit });
  await table.put(next);
  return next;
}

/** Call it inside a read-write transaction on `table`. A row that is missing or already deleted stays as it is. */
async function entomb<T>({ table, id, edit }: { table: Table<SavedRow<T>, string>; id: string; edit: Edit }): Promise<void> {
  const current = await table.get(id);
  if (!isLive(current)) return;
  await table.put(tombstoneOf({ id, lamport: current.lamport }, edit));
}

/** The device id never changes, so reading it before the transaction is safe and keeps `kv` out of the lock. */
async function nextEdit({ db, now }: DexieContext): Promise<Edit> {
  const record = await db.kv.get('deviceId');
  const deviceId = parseKv('deviceId', record?.value);
  if (deviceId === undefined) throw new Error('The store has no device id, although creating it writes one.');
  return { deviceId, at: now() };
}
