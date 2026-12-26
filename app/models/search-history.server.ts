/**
 * The searches of a reader, as rows in `search_history`.
 *
 * NOTHING WRITES A ROW ANY MORE. A search stays on the device now. What was stored
 * before is still read, for the carry-over into the new store and for the word deck
 * of an old tab, and it goes with the account.
 *
 * THE ORDER IS THE ORDER OF FIRST TRANSLATION: a row's `at` is the instant its
 * search was first run, and looking at the word again did not move it.
 *
 * NOTHING HERE LOGS A QUERY. This module holds a user id and a typed word in one
 * scope, so it writes no log line at any level.
 */
import { desc, eq } from 'drizzle-orm';

import { searchHistory, type SelectSearchHistory } from '#drizzle/schema';
import { getRawDb } from '#drizzle/db';

/** The most recorded searches one reader keeps, oldest dropped first. */
export const HISTORY_MAX_ENTRIES = 500;

/**
 * One reader's log, newest FIRST-TRANSLATED first. Looking at an entry again
 * does not reorder it.
 *
 * @param limit - how many rows to return. The overview asks for a handful and
 *   the history screen asks for the cap, so the ceiling is the cap itself
 *   rather than an unbounded read.
 */
export async function listSearchHistory(userId: number, limit: number = HISTORY_MAX_ENTRIES): Promise<SelectSearchHistory[]> {
  const db = getRawDb();
  return db
    .select()
    .from(searchHistory)
    .where(eq(searchHistory.userId, userId))
    .orderBy(desc(searchHistory.at), desc(searchHistory.id))
    .limit(Math.min(limit, HISTORY_MAX_ENTRIES));
}
