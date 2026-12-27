/**
 * The values of this device that are NOT among `KvValues` (maker-keys.ts): the keys of the reader's model
 * connections, and the course that is being made. No sync, no export and no screen reads them. Erase deletes them
 * with the database. Workers call this, each with the name of the open database of the reader.
 *
 * NOTHING OF IT IS EVER IN A DATABASE THAT IS LEFT OVER, because its words are offered to the next account
 * (left-over.ts).
 *
 * The database is opened for one call and closed again, so that an Erase in the page is never held up.
 */
import type { Collection } from 'dexie';
import { z } from 'zod';

import { KenningDb } from './db';
import { databaseExists } from './delete-database';
import type { KvRecord } from './kv-values';
import { isLeftOver } from './owner';
import { StoreError } from './store-error';

const storedText = z.string().min(1);

export interface HiddenKv {
  read: (key: string) => Promise<string | null>;
  /** null deletes. Throws `closed` when another tab has erased this device. */
  write: (key: string, value: string | null) => Promise<void>;
  /** Deletes every value whose name starts like this. */
  forgetAll: (prefix: string) => Promise<void>;
}

async function withDb<Result>(name: string, work: (db: KenningDb) => Promise<Result>): Promise<Result> {
  const db = new KenningDb({ name });
  try {
    return await work(db);
  } finally {
    db.close();
  }
}

export function hiddenKv(database: string): HiddenKv {
  /** Opening a database that is gone would make it again. */
  const forget = async (named: (db: KenningDb) => Collection<KvRecord, string>): Promise<void> => {
    if (await databaseExists(database)) await withDb(database, (db) => named(db).delete());
  };
  const keep = async (key: string, value: string): Promise<void> => {
    if (!(await databaseExists(database))) throw new StoreError({ kind: 'closed', message: 'The store was erased.' });
    await withDb(database, (db) =>
      db.transaction('rw', db.kv, async () => {
        if (!(await isLeftOver(db))) await db.kv.put({ key, value });
      }),
    );
  };
  return {
    read: async (key) => {
      if (!(await databaseExists(database))) return null;
      return withDb(database, async (db) => storedText.safeParse((await db.kv.get(key))?.value).data ?? null);
    },
    write: (key, value) => (value === null ? forget((db) => db.kv.where('key').equals(key)) : keep(key, value)),
    forgetAll: (prefix) => forget((db) => db.kv.where('key').startsWith(prefix)),
  };
}
