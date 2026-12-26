/**
 * What the flashcards of the old screens count per list item. New screens write review events instead.
 * The tallies stay on this device, and each becomes one event (item-languages.ts).
 */
import type { FoldCard } from '#app/lib/tutor/types';
import type { KenningDb, Tally } from './db';
import { fillLanguages } from './item-languages';
import { parseKv } from './kv-values';
import { tablesOf } from './migrate-legacy';
import type { Stored } from './ports';
import { editedRow, toStored, toStoredList, type LiveRow } from './saved-row';

export interface Tallies {
  get(id: string): Promise<Stored<Tally> | null>;
  list(): Promise<Stored<Tally>[]>;
  put(tally: Tally): Promise<Stored<Tally>>;
  /** From a backup file. Unlike `put`, it makes the events too. */
  restore(tallies: readonly Tally[]): Promise<void>;
}

export function dexieTallies({ db, fold, now }: { db: KenningDb; fold: FoldCard; now: () => number }): Tallies {
  async function write(tally: Tally): Promise<LiveRow<Tally>> {
    const record = await db.kv.get('deviceId');
    const deviceId = parseKv('deviceId', record?.value);
    if (deviceId === undefined) throw new Error('The store has no device id.');
    const row = editedRow({ row: tally, current: await db.tallies().get(tally.id), edit: { deviceId, at: now() } });
    // Nothing sends a tally, so none is ever unsent.
    delete row.dirty;
    await db.tallies().put(row);
    return row;
  }

  return {
    get: async (id) => toStored(await db.tallies().get(id)),
    list: async () => toStoredList(await db.tallies().toArray()),
    put: (tally) => db.transaction('rw', db.tallies(), db.kv, () => write(tally)),
    restore: (tallies) =>
      db.transaction('rw', tablesOf(db), async () => {
        for (const tally of tallies) await write(tally);
        await fillLanguages({ db, fold, now });
      }),
  };
}
