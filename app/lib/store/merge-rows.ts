/**
 * Brings rows and events of another device into the store. Every function here runs inside a read-write
 * transaction of the caller, together with the cursor or the fingerprint that says they have arrived.
 */
import type { FoldCard, ReviewEvent } from '#app/lib/tutor/types';
import type { KenningDb } from './db';
import { pruneHistory } from './history-limit';
import type { RowCollection } from './ports';
import { refoldCard } from './review-log';
import { isSameValue } from './same-value';
import { mergedRow, toEvent, type AnyRow, type RowSource, type SavedRow } from './saved-row';

export interface MergeRows {
  db: KenningDb;
  now: () => number;
  collection: RowCollection;
  rows: readonly SavedRow<AnyRow>[];
  from: RowSource;
}

export async function mergeRows({ db, now, collection, rows, from }: MergeRows): Promise<void> {
  if (rows.length === 0) return;
  const table = db.synced(collection);
  const saved = await table.bulkGet(rows.map((row) => row.id));
  const byId = new Map(saved.flatMap((row) => (row === undefined ? [] : [[row.id, row] as const])));

  const changed = new Map<string, SavedRow<AnyRow>>();
  for (const incoming of rows) {
    const next = mergedRow({ incoming, current: byId.get(incoming.id), from });
    if (next === null) continue;
    byId.set(next.id, next);
    changed.set(next.id, next);
  }
  await table.bulkPut([...changed.values()]);
  // In this transaction, so that an entry beyond the limit never shows and is not asked for again.
  if (collection === 'history') await pruneHistory(db.rows('history'), now());
}

export interface MergeEvents {
  db: KenningDb;
  fold: FoldCard;
  events: readonly ReviewEvent[];
}

/** The copy of the server is final: another device may have used the same id for its own event first. */
export async function mergeServerEvents({ db, fold, events }: MergeEvents): Promise<void> {
  const known = await db.reviews.bulkGet(events.map((event) => event.id));
  const touched = new Set<string>();
  for (const [index, event] of events.entries()) {
    const mine = known[index];
    if (mine !== undefined && isSameValue(toEvent(mine), event)) continue;
    touched.add(event.itemKey);
    if (mine !== undefined) touched.add(mine.itemKey);
  }
  // Also an event that reads the same: the server has it now, so it is no longer unsent.
  await db.reviews.bulkPut([...events]);
  for (const itemKey of touched) await refoldCard({ db, fold, itemKey });
}

/** Events made out of the tallies of the old build. One that is here already stays as it is. */
export async function addEvents({ db, fold, events }: MergeEvents): Promise<void> {
  const known = await db.reviews.bulkGet(events.map((event) => event.id));
  const fresh = events.filter((_event, index) => known[index] === undefined);
  await db.reviews.bulkAdd(fresh.map((event) => ({ ...event, dirty: 1 as const })));
  for (const itemKey of new Set(fresh.map((event) => event.itemKey))) await refoldCard({ db, fold, itemKey });
}
