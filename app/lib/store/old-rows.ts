/** Brings the rows of the old build into a database of this one, from the old database or from the old document. */
import type { Clock } from './clock';
import type { KenningDb } from './db';
import type { OldRows } from './legacy-rows';
import { mergeRows } from './merge-rows';
import { isNewer, type StampRef } from './ports';
import type { RowSource } from './saved-row';

/** Older than every stamp. */
const NO_STAMP: StampRef = { lamport: -1, deviceId: '' };

/** Every table that {@link addOldRows} and `fillLanguages` touch. */
export function tablesOf(db: KenningDb) {
  return [
    db.synced('lists'),
    db.synced('listItems'),
    db.synced('notes'),
    db.synced('favorites'),
    db.synced('history'),
    db.tallies(),
    db.reviews,
    db.cards,
    db.kv,
    db.quarantine,
  ];
}

export interface AddOldRows {
  db: KenningDb;
  clock: Clock;
  rows: OldRows;
  from: RowSource;
}

/** Call it inside a read-write transaction on {@link tablesOf}. */
export async function addOldRows({ db, clock, rows, from }: AddOldRows): Promise<void> {
  for (const [collection, incoming] of rows.rows) await mergeRows({ db, clock, collection, rows: incoming, from });
  const mine: (StampRef | undefined)[] = await db.tallies().bulkGet(rows.tallies.map((tally) => tally.id));
  await db.tallies().bulkPut(rows.tallies.filter((tally, index) => isNewer(tally, mine[index] ?? NO_STAMP)));
  await db.quarantine.bulkPut(rows.unreadable);
}
