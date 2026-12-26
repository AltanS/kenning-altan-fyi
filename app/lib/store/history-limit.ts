/**
 * History is the one collection with a limit. It is kept on every write and on every pull.
 *
 * What the reader brings in, from a file or from words that are left over, never pushes an entry out that
 * is here already. It gets the free places, the newest first, and the reader hears how many had none.
 *
 * UNSENT ENTRIES GO TOO, AND NOTHING IS LOST BY IT. Every device lets go of the same entries, by the same
 * two rules, and the server keeps no more than HISTORY_KEEP either. So an entry beyond the limit would
 * reach no page on any device if it were sent first. A deleted entry has no `at`, so its tombstone is
 * never pruned: a delete always goes out.
 *
 * By age only with a time that the server confirmed. A clock that is two years ahead would delete everything.
 */
import type { Table } from 'dexie';

import { DAY_MS } from '#app/lib/tutor/types';
import type { Clock } from './clock';
import { HISTORY_KEEP, HISTORY_MAX_AGE_DAYS, type EntryRow } from './ports';
import { compareIds, type AnyRow, type LiveRow, type SavedRow } from './saved-row';

/** Call it inside a read-write transaction on `table`. Pruned entries leave no tombstone: the reader did not delete them. */
export async function pruneHistory(table: Table<SavedRow<EntryRow>, string>, clock: Clock): Promise<void> {
  if (clock.isConfirmed()) await table.where('at').below(oldestTime(clock)).delete();
  // Tombstones have no `at`, so the index counts live entries only.
  const surplus = (await table.orderBy('at').count()) - HISTORY_KEEP;
  if (surplus > 0) await table.orderBy('at').limit(surplus).delete();
}

function oldestTime(clock: Clock): number {
  return clock.now() - HISTORY_MAX_AGE_DAYS * DAY_MS;
}

export interface NewEntries {
  table: Table<SavedRow<EntryRow>, string>;
  clock: Clock;
  /** Entries that are not on this device, or deleted here. */
  entries: readonly LiveRow<AnyRow>[];
}

/** The ids of the new entries that have a place. Call it inside a transaction on `table`. */
export async function withPlace({ table, clock, entries }: NewEntries): Promise<ReadonlySet<string>> {
  const free = Math.max(0, HISTORY_KEEP - (await table.orderBy('at').count()));
  const newestFirst = entries.toSorted((a, b) => Number(b.at) - Number(a.at) || compareIds(a.id, b.id));
  // The next write would delete the older ones again.
  const young = clock.isConfirmed() ? newestFirst.filter((entry) => Number(entry.at) >= oldestTime(clock)) : newestFirst;
  return new Set(young.slice(0, free).map((entry) => entry.id));
}
