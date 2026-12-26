/**
 * The reader's own ask log, as rows in `explanation_asks`.
 *
 * WHY THERE ARE TWO TABLES is argued at the top of
 * `drizzle/schema/explanation-asks.ts`. In one line: `explanations` is a shared
 * ledger keyed by the question and carrying no reader at all, so it cannot say
 * what anybody asked, and it must not learn.
 *
 * NOTHING WRITES A QUESTION ANY MORE. The rows from before are still read, and
 * they go with the account. The read takes the reader first, and the reader is
 * always part of the WHERE clause.
 *
 * NOTHING HERE LOGS A QUESTION. This module holds an account id and free text a
 * person typed in one scope, which makes it one of the few places the product
 * could turn its own log file into a transcript. It writes no log line at any
 * level, the same rule `app/models/search-history.server.ts` follows. Keep it
 * that way.
 */
import { count, desc, eq } from 'drizzle-orm';

import { explanationAsks, type SelectExplanationAsk } from '#drizzle/schema';
import { getRawDb } from '#drizzle/db';

/** The most asks one page of the list screen adds. */
export const EXPLANATION_ASKS_PAGE_SIZE = 20;

/**
 * The most rows one read may return, whatever it asks for.
 *
 * THE SCREEN GROWS ITS WINDOW RATHER THAN PAGING THROUGH IT: "show more" asks
 * for the same rows plus twenty, so the URL alone says what is on screen and the
 * back button works. That makes the limit a reader-controlled number, so it
 * needs a ceiling, and this is it. Ten presses of a button nobody presses ten
 * times.
 */
export const EXPLANATION_ASKS_MAX_ROWS = 200;

/** One page of the ask list. */
export interface ExplanationAskPage {
  /** This page's rows, newest first. */
  rows: SelectExplanationAsk[];
  /** Every ask this reader has, so the screen can say whether a next page exists. */
  total: number;
}

/** Where one page starts and how long it is. */
export interface ExplanationAskPageParams {
  limit?: number;
  offset?: number;
}

/**
 * One reader's asks, newest first.
 *
 * THE COUNT RUNS BESIDE THE PAGE, not after it, which is the shape every list
 * model in this app uses: a "show more" control that does not know the total
 * either guesses or asks for one row more than it shows, and both are a rule
 * living on the screen instead of in the query.
 *
 * @param userId Whose log.
 * @param params The window. The limit is clamped to `EXPLANATION_ASKS_MAX_ROWS`,
 *   so a hand-edited query string cannot ask for the whole log in one request.
 */
export async function listExplanationAsks(
  userId: number,
  params: ExplanationAskPageParams = {},
): Promise<ExplanationAskPage> {
  const db = getRawDb();
  const limit = Math.min(params.limit ?? EXPLANATION_ASKS_PAGE_SIZE, EXPLANATION_ASKS_MAX_ROWS);
  const offset = Math.max(params.offset ?? 0, 0);

  const [rows, totalRow] = await Promise.all([
    db
      .select()
      .from(explanationAsks)
      .where(eq(explanationAsks.userId, userId))
      .orderBy(desc(explanationAsks.askedAt), desc(explanationAsks.id))
      .limit(limit)
      .offset(offset),
    db
      .select({ value: count() })
      .from(explanationAsks)
      .where(eq(explanationAsks.userId, userId))
      .then((result) => result[0]),
  ]);

  return { rows, total: Number(totalRow?.value ?? 0) };
}
