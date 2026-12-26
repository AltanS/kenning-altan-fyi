/**
 * The operator's view of the translations that readers voted down.
 *
 * NOTHING WRITES A VOTE ANY MORE. The rows from before are still read, and a vote
 * goes with the account that cast it.
 *
 * THE DATABASE IS A PARAMETER, NEVER AN IMPORT.
 *   The same rule `app/models/votes.server.ts` follows, for the same reason:
 *   `drizzle/db.ts` opens a connection pool at module load, and this module is
 *   reached from an API route and from an admin page, each holding its own handle. Only the TYPE is imported, so importing this file
 *   opens nothing.
 *
 * EVERY TABLE HERE IS SHARED. `translation_votes` and `translations` both
 * describe the one dictionary this installation serves, so `getRawDb()` is the
 * correct handle and no filter narrows these statements to a reader.
 *
 * THE PRIVACY RULE THAT SHAPES THE READS.
 *   A vote row holds a translation id and an account id and nothing else, and
 *   the file comment in `drizzle/schema/votes.ts` says why that is safe.
 *
 *   `listDownVotedTranslations` DOES name words, and it is sound for a reason
 *   worth stating rather than assuming. It starts from the votes, unlike
 *   `listFlaggedForReview` next door, so it has to earn the claim differently:
 *   it groups the account column away before anything is selected, and the
 *   account column is neither selected nor filtered on. What comes out is "this
 *   edge scored badly", never "this reader judged this word". Selecting
 *   `accountId` here, or filtering by it, would turn the operator's page into
 *   the search log this product says it does not keep.
 */

import { alias } from 'drizzle-orm/pg-core';
import { desc, eq, sql } from 'drizzle-orm';

import type { DictionaryDb } from '#app/lib/dictionary/queries.server';
import type { PaginationParams } from '#app/lib/pagination.server';
import { headwords, senses, translationVotes, translations } from '#drizzle/schema';

/**
 * The two counted expressions of the list below.
 *
 * ONE QUERY, NOT TWO. `count(*) filter (where ...)` computes both directions in
 * a single pass over the same index range, and two round trips would also be
 * two MOMENTS: a vote landing between them produces a tally that never existed.
 */
const UP_COUNT = sql<number>`count(*) filter (where ${translationVotes.value} = 1)`.mapWith(Number);
const DOWN_COUNT = sql<number>`count(*) filter (where ${translationVotes.value} = -1)`.mapWith(Number);

/** One down-voted edge, as the operator's page renders it. */
export interface DownVotedTranslationView {
  translationId: string;
  /** The translated word itself, which is what the reader judged. */
  lemma: string;
  /** The language the word was looked up in. */
  fromLanguageCode: string;
  /** The language it was translated into. */
  toLanguageCode: string;
  up: number;
  down: number;
  /** When the most recent vote on this edge landed, which is what "newest first" orders by. */
  lastVotedAt: Date;
}

/**
 * Every edge a reader has voted down, worst-hit first by recency.
 *
 * NEWEST FIRST MEANS NEWEST VOTE, NOT NEWEST EDGE. The operator is reading a
 * complaint queue: an edge imported two years ago that was voted down this
 * morning is the one to look at, and ordering by the edge's own `createdAt`
 * would bury it under freshly generated rows nobody has judged.
 *
 * A ROW APPEARS AS SOON AS IT HAS ONE DOWN-VOTE, with no minimum and no score
 * threshold. Nothing automatic hangs off this list (M194 decision 8), so the
 * cost of showing a row too early is a person reading one extra line, and the
 * cost of hiding it is a signal nobody sees. The `up` count is beside it so the
 * reader can tell a disputed word from a rejected one.
 *
 * @param db The database handle.
 * @param limit How many rows to return.
 * @returns the edges, with their word and their direction.
 */
export async function listDownVotedTranslations(db: DictionaryDb, limit: number): Promise<DownVotedTranslationView[]> {
  return downVotedQuery(db).limit(limit);
}

/**
 * The one statement both readers of this list run.
 *
 * IT IS SHARED RATHER THAN COPIED because the grouping is the privacy rule. Two
 * copies of a five-join aggregate would be two chances to select the account
 * column back into the answer, and the second copy is the one nobody rereads.
 */
function downVotedQuery(db: DictionaryDb) {
  const fromSenses = alias(senses, 'from_senses');
  const fromHeadwords = alias(headwords, 'from_headwords');
  const toSenses = alias(senses, 'to_senses');
  const toHeadwords = alias(headwords, 'to_headwords');

  return db
    .select({
      translationId: translations.id,
      lemma: toHeadwords.lemma,
      fromLanguageCode: fromHeadwords.languageCode,
      toLanguageCode: toHeadwords.languageCode,
      up: UP_COUNT,
      down: DOWN_COUNT,
      lastVotedAt: sql<Date>`max(${translationVotes.updatedAt})`,
    })
    .from(translationVotes)
    .innerJoin(translations, eq(translations.id, translationVotes.translationId))
    .innerJoin(fromSenses, eq(fromSenses.id, translations.fromSenseId))
    .innerJoin(fromHeadwords, eq(fromHeadwords.id, fromSenses.headwordId))
    .innerJoin(toSenses, eq(toSenses.id, translations.toSenseId))
    .innerJoin(toHeadwords, eq(toHeadwords.id, toSenses.headwordId))
    // The grouping is what removes the account column from the answer. Every
    // selected expression is either grouped or aggregated, so no row that
    // leaves this statement can be traced back to one reader.
    .groupBy(translations.id, toHeadwords.lemma, fromHeadwords.languageCode, toHeadwords.languageCode)
    .having(sql`count(*) filter (where ${translationVotes.value} = -1) > 0`)
    .orderBy(desc(sql`max(${translationVotes.updatedAt})`));
}

/**
 * The same list, one page at a time, with the count the envelope needs.
 *
 * WHY IT IS A SECOND FUNCTION AND NOT A THIRD PARAMETER. `listDownVotedTranslations`
 * answers the operator's PAGE, which shows one screenful and no navigation; this
 * answers the API's list endpoint, which owes its caller a `total` as well. The
 * two share the statement above rather than the signature, so the page cannot
 * start paying for a `COUNT(*)` it never renders.
 *
 * THE COUNT IS RUN IN PARALLEL AND COUNTS EDGES, NOT VOTES. One edge with nine
 * down-votes is one row in the list, so counting the vote rows would report a
 * total the caller can never page to.
 *
 * @param db The database handle.
 * @param pagination How many rows, and where to start.
 * @returns The page, and how many down-voted edges exist in total.
 */
export async function listDownVotedTranslationsPage(
  db: DictionaryDb,
  pagination: PaginationParams,
): Promise<{ rows: DownVotedTranslationView[]; total: number }> {
  const [rows, totalRow] = await Promise.all([
    downVotedQuery(db).limit(pagination.limit).offset(pagination.offset),
    db
      .select({ value: sql<number>`count(distinct ${translationVotes.translationId})`.mapWith(Number) })
      .from(translationVotes)
      .where(eq(translationVotes.value, -1))
      .then((result) => result[0]),
  ]);

  return { rows, total: Number(totalRow?.value ?? 0) };
}
