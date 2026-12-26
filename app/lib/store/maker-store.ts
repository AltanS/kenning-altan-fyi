/**
 * What only the course maker keeps, in the values of this device: the run that is under way, and the key of the
 * reader's model account when they chose "Stay connected". No sync, no export: neither reads these values.
 * Erase deletes them with the database.
 *
 * NOTHING OF IT IS EVER IN A DATABASE THAT IS LEFT OVER, because its words are offered to the next account
 * (left-over.ts). So there a run lives only as long as its tab.
 *
 * THE KEY IS NOT ONE OF `KvValues`, so no screen can read it through the `Store` of the page. The database is
 * opened for one call and closed again, so that an Erase in the page is never held up.
 */
import { z } from 'zod';

import { makerStateSchema, type MakerState } from '#app/lib/own-course/run';
import type { MakerStore } from '#app/lib/own-course/worker/maker';
import { KenningDb } from './db';
import { databaseExists } from './delete-database';
import { MAKER_KEYS } from './maker-keys';
import { isLeftOver } from './owner';
import { StoreError } from './store-error';

const storedText = z.string().min(1);

async function withDb<Result>(name: string, work: (db: KenningDb) => Promise<Result>): Promise<Result> {
  const db = new KenningDb({ name });
  try {
    return await work(db);
  } finally {
    db.close();
  }
}

export function makerStore(database: string): MakerStore {
  const forget = async (key: string): Promise<void> => {
    if (await databaseExists(database)) await withDb(database, (db) => db.kv.delete(key));
  };
  const keep = async (key: string, value: string): Promise<void> => {
    // Another tab has erased this device while a run was under way. Opening the database would make it again.
    if (!(await databaseExists(database))) throw new StoreError({ kind: 'closed', message: 'The store was erased.' });
    await withDb(database, (db) =>
      db.transaction('rw', db.kv, async () => {
        if (!(await isLeftOver(db))) await db.kv.put({ key, value });
      }),
    );
  };
  const write = (key: string, value: string | null): Promise<void> => (value === null ? forget(key) : keep(key, value));
  const read = async (key: string): Promise<string | null> => {
    if (!(await databaseExists(database))) return null;
    return withDb(database, async (db) => storedText.safeParse((await db.kv.get(key))?.value).data ?? null);
  };
  return {
    readKey: () => read(MAKER_KEYS.key),
    writeKey: (key) => write(MAKER_KEYS.key, key),
    readRun: async () => {
      const text = await read(MAKER_KEYS.run);
      return text === null ? null : readRun(text);
    },
    writeRun: (state) => write(MAKER_KEYS.run, state === null ? null : JSON.stringify(state)),
  };
}

/**
 * A run of another build that cannot be read counts as none. The cause is not passed on: the message of
 * `JSON.parse` quotes the text, and the wish of the reader is in it.
 */
function readRun(text: string): MakerState | null {
  try {
    return makerStateSchema.safeParse(JSON.parse(text)).data ?? null;
  } catch {
    return null;
  }
}
