/**
 * What the flashcards of the old screens count per list item. New screens write review events instead.
 * The tallies stay on this device, and each becomes one event (item-languages.ts).
 */
import type { Clock } from './clock';
import type { KenningDb, Tally } from './db';
import { parseKv } from './kv-values';
import type { Stored } from './ports';
import { editBy, editedRow, toStored, toStoredList, visible, type LiveRow } from './saved-row';

export interface Tallies {
  get(id: string): Promise<Stored<Tally> | null>;
  list(): Promise<Stored<Tally>[]>;
  put(tally: Tally): Promise<Stored<Tally>>;
}

export function dexieTallies({ db, clock }: { db: KenningDb; clock: Clock }): Tallies {
  async function write(tally: Tally): Promise<LiveRow<Tally>> {
    const record = await db.kv.get('deviceId');
    const deviceId = parseKv('deviceId', record?.value);
    if (deviceId === undefined) throw new Error('The store has no device id.');
    const current = await db.tallies().get(tally.id);
    const row = editedRow({ row: tally, current, edit: editBy({ deviceId, clock }), seen: undefined });
    // Nothing sends a tally, so none is ever unsent.
    delete row.dirty;
    await db.tallies().put(row);
    return row;
  }

  return {
    get: async (id) => toStored(await db.tallies().get(id)),
    list: async () => toStoredList(await db.tallies().toArray()),
    put: async (tally) => visible(await db.transaction('rw', db.tallies(), db.kv, async () => write(tally))),
  };
}
