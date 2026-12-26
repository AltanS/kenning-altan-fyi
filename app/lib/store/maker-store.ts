/**
 * What only the course maker keeps, in the values of this device: the run that is under way, and the key of the
 * reader's model account when they chose "Stay connected". No sync, no export: neither reads these values.
 * Erase deletes them with the database.
 *
 * THE KEY IS NOT ONE OF `KvValues`, so no screen can read it through the `Store` of the page. The database is
 * opened for one call and closed again, so that an Erase in the page is never held up.
 */
import { z } from 'zod';

import { makerStateSchema, type MakerState } from '#app/lib/own-course/run';
import type { MakerStore } from '#app/lib/own-course/worker/maker';
import { KenningDb } from './db';

const KEY = 'openrouterKey';
const RUN = 'ownCourseRun';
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
  const write = (key: string, value: string | null): Promise<void> =>
    withDb(database, async (db) => {
      if (value === null) await db.kv.delete(key);
      else await db.kv.put({ key, value });
    });
  const read = (key: string): Promise<string | null> =>
    withDb(database, async (db) => {
      const value = (await db.kv.get(key))?.value;
      const text = storedText.safeParse(value);
      return text.success ? text.data : null;
    });
  return {
    readKey: () => read(KEY),
    writeKey: (key) => write(KEY, key),
    async readRun(): Promise<MakerState | null> {
      const text = await read(RUN);
      if (text === null) return null;
      // A run of another build that cannot be read counts as none.
      const state = makerStateSchema.safeParse(JSON.parse(text));
      return state.success ? state.data : null;
    },
    writeRun: (state) => write(RUN, state === null ? null : JSON.stringify(state)),
  };
}
