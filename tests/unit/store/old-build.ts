/**
 * A tab of the last release, as far as its database goes: the real TinyBase store, the real functions of
 * the old screens and the real persister. So the file it leaves is the file a reader has.
 */
import 'fake-indexeddb/auto';
import { createIndexedDbPersister } from 'tinybase/persisters/persister-indexed-db';
import type { Store as TinyStore } from 'tinybase';

import { createPrimaryStore } from '#app/lib/local-store/tinybase';
import { OLD_DATABASE } from '#app/lib/store/legacy-file';

/** Opens the old database, lets `work` write to it, saves, and closes the tab. */
export async function inOldTab(work: (options: { store: TinyStore }) => Promise<void>): Promise<void> {
  const store = createPrimaryStore();
  const persister = createIndexedDbPersister(store, OLD_DATABASE);
  await persister.load();
  await work({ store });
  await persister.save();
  await persister.destroy();
}

/** Every record of the database as text, to compare it before and after. */
export async function dumpOldDatabase(): Promise<string> {
  const database = await opened(indexedDB.open(OLD_DATABASE));
  const names = [...database.objectStoreNames];
  const records: Record<string, unknown[]> = {};
  for (const name of names) records[name] = await opened(database.transaction(name).objectStore(name).getAll());
  const { version } = database;
  database.close();
  return JSON.stringify({ version, records });
}

export async function forgetOldDatabase(): Promise<void> {
  await opened(indexedDB.deleteDatabase(OLD_DATABASE));
}

export function opened<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.addEventListener('success', () => resolve(request.result));
    request.addEventListener('error', () => reject(new Error('IndexedDB refused', { cause: request.error })));
  });
}
