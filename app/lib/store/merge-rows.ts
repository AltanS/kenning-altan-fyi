/**
 * Brings rows and events of another device into the store. Every function here runs inside a read-write
 * transaction of the caller, together with the cursor or the fingerprint that says they have arrived.
 */
import type { FoldCard, ReviewEvent } from '#app/lib/tutor/types';
import type { Clock } from './clock';
import { mergedCourse } from './course-versions';
import type { KenningDb } from './db';
import { pruneHistory } from './history-limit';
import { keptCourse } from './kept-course';
import { keepTexts, keptText, textOf, type KeptNote } from './kept-text';
import type { RowCollection } from './ports';
import { refoldCard } from './review-log';
import { isSameValue } from './same-value';
import { takenOver, toEvent, UNSENT, type AnyRow, type LiveRow, type Merge, type RowSource, type SavedRow } from './saved-row';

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
  const kept: KeptNote[] = [];
  const copies: LiveRow<AnyRow>[] = [];
  for (const incoming of rows) {
    const current = byId.get(incoming.id);
    const meeting = { incoming, current, from };
    const next = isOtherText({ ...meeting, collection }) ? takenOver(meeting) : mergedCourse(meeting);
    const winner = next ?? current ?? incoming;
    for (const loser of [current, incoming].filter((row) => row !== undefined)) {
      const text = keptText({ collection, winner, loser });
      if (text !== null) kept.push(text);
      const copy = keptCourse({ winner, loser });
      if (copy !== null) copies.push(copy);
    }
    if (next === null) continue;
    byId.set(next.id, next);
    changed.set(next.id, next);
  }
  await table.bulkPut([...changed.values()]);
  await keepTexts(db, kept);
  // Like every other row, because the copy can be here already, also a changed or a deleted one.
  await mergeRows({ db, clock, collection, rows: copies, from: from === 'left-over' ? from : 'copy' });
  // In this transaction, so that an entry beyond the limit never shows and is not asked for again. What the
  // reader takes in asks for its place before it gets here (history-limit.ts).
  if (collection === 'history' && from !== 'left-over') await pruneHistory(db.rows('history'), clock);
}

/**
 * One stamp names one version. When the server holds another text under the same one, this device is wrong,
 * and its own text is kept beside it.
 */
function isOtherText({ incoming, current, from, collection }: Merge & { collection: RowCollection }): boolean {
  if (from !== 'server' || current === undefined) return false;
  if (current.lamport !== incoming.lamport || current.deviceId !== incoming.deviceId) return false;
  return textOf({ collection, row: incoming }) !== textOf({ collection, row: current });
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
