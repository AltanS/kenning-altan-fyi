/**
 * Brings rows and events of another device into the store. Every function here runs inside a read-write
 * transaction of the caller, together with the cursor or the fingerprint that says they have arrived.
 */
import type { FoldCard, ReviewEvent } from '#app/lib/tutor/types';
import type { Clock } from './clock';
import type { KenningDb } from './db';
import { pruneHistory } from './history-limit';
import { holdsText, keepTexts, keptText } from './kept-text';
import type { RowCollection } from './ports';
import { refoldCard } from './review-log';
import { isSameValue } from './same-value';
import { mergedRow, toEvent, UNSENT, type AnyRow, type RowSource, type SavedRow } from './saved-row';

export interface MergeRows {
  db: KenningDb;
  clock: Clock;
  collection: RowCollection;
  rows: readonly SavedRow<AnyRow>[];
  from: RowSource;
}

/** The transaction has to cover notes too, because a text that loses its place goes there. */
export async function mergeRows({ db, clock, collection, rows, from }: MergeRows): Promise<void> {
  if (rows.length === 0) return;
  const table = db.synced(collection);
  const saved = await table.bulkGet(rows.map((row) => row.id));
  const byId = new Map(saved.flatMap((row) => (row === undefined ? [] : [[row.id, row] as const])));

  const changed = new Map<string, SavedRow<AnyRow>>();
  const kept: NonNullable<ReturnType<typeof keptText>>[] = [];
  for (const incoming of rows) {
    const current = byId.get(incoming.id);
    const next = mergedRow({ incoming, current, from });
    if (current !== undefined) {
      const isTaken = next !== null && next.lamport === incoming.lamport && next.deviceId === incoming.deviceId;
      const text = keptText(isTaken ? { collection, winner: incoming, loser: current } : { collection, winner: current, loser: incoming });
      if (text !== null) kept.push(text);
    }
    if (next === null) continue;
    // Only a text is ever compared with what its writer had seen.
    if (!holdsText(collection)) delete next.writtenOver;
    byId.set(next.id, next);
    changed.set(next.id, next);
  }
  await table.bulkPut([...changed.values()]);
  await keepTexts(db, kept);
  // In this transaction, so that an entry beyond the limit never shows and is not asked for again.
  if (collection === 'history') await pruneHistory(db.rows('history'), clock);
}

export interface MergeEvents {
  db: KenningDb;
  clock: Clock;
  fold: FoldCard;
  events: readonly ReviewEvent[];
}

/** The copy of the server is final: another device may have used the same id for its own event first. */
export async function mergeServerEvents({ db, clock, fold, events }: MergeEvents): Promise<void> {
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
  for (const itemKey of touched) await refoldCard({ db, clock, fold, itemKey });
}

/** Events that no server has: from a file, or made out of the tallies of the old build. One that is here already stays as it is. */
export async function addEvents({ db, clock, fold, events }: MergeEvents): Promise<ReviewEvent[]> {
  const known = await db.reviews.bulkGet(events.map((event) => event.id));
  const fresh = [...new Map(events.filter((_event, index) => known[index] === undefined).map((event) => [event.id, event])).values()];
  await db.reviews.bulkPut(fresh.map((event) => ({ ...event, dirty: UNSENT })));
  for (const itemKey of new Set(fresh.map((event) => event.itemKey))) await refoldCard({ db, clock, fold, itemKey });
  return fresh;
}
