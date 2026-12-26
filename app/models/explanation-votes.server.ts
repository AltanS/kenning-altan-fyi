/**
 * The operator's view of the written explanations that readers voted down.
 *
 * NOTHING WRITES A VOTE ANY MORE. The rows from before are still read, and a vote
 * goes with the account that cast it.
 *
 * THE DATABASE IS A PARAMETER, NEVER AN IMPORT.
 *   The same rule `translation-votes.server.ts` follows, for the same reason:
 *   `drizzle/db.ts` opens a connection pool at module load, and this module is
 *   reached from an admin page holding its own handle. Only the TYPE is imported, so importing this file
 *   opens nothing.
 *
 * EVERY TABLE HERE IS SHARED. `explanation_votes` and `explanations` both
 * describe this installation's one ledger of answered questions, so `getRawDb()`
 * is the correct handle and no filter narrows these statements to a reader.
 *
 * THE GOVERNANCE THAT SHAPES THE READS, AND WHY IT IS STRICTER HERE.
 *   A vote row holds an explanation id and an account id and nothing else, and
 *   `drizzle/schema/votes.ts` says why. An explanation id is not a shared-zone
 *   object the way an enrichment id is: the row exists because somebody typed
 *   that question. So this file offers NO per-reader listing, no export and no
 *   path from an account to the questions it judged.
 *
 *   `listDownVotedExplanations` DOES name questions, and it is sound for a
 *   reason worth stating rather than assuming. It groups the account column away
 *   before anything is selected, and the account column is neither selected nor
 *   filtered on, so what comes out is "this answer scored badly", never "this
 *   reader judged this question". It joins the ledger and nothing else: the
 *   authorship table and the profile table are deliberately out of reach, so an
 *   operator triaging a down-voted answer cannot also learn who asked for it
 *   from the same screen. Selecting the account column here, or joining either
 *   of those two tables, would defeat both claims at once.
 */

import { desc, eq, sql } from 'drizzle-orm';

import type { DictionaryDb } from '#app/lib/dictionary/queries.server';
import { explanationVotes, explanations } from '#drizzle/schema';

/**
 * The two counted expressions of the list below.
 *
 * ONE QUERY, NOT TWO. `count(*) filter (where ...)` computes both directions in
 * a single pass over the same index range, and two round trips would also be two
 * MOMENTS: a vote landing between them produces a tally that never existed.
 */
const UP_COUNT = sql<number>`count(*) filter (where ${explanationVotes.value} = 1)`.mapWith(Number);
const DOWN_COUNT = sql<number>`count(*) filter (where ${explanationVotes.value} = -1)`.mapWith(Number);

/** One down-voted explanation, as the operator's page renders it. */
export interface DownVotedExplanationView {
  explanationId: string;
  /** The question itself, which is what the answer under judgement was about. */
  question: string;
  /** The language the words in the question belong to. */
  from: string;
  /** The language the answer is written in. */
  to: string;
  up: number;
  down: number;
  /** When the most recent vote on this answer landed, which is what "newest first" orders by. */
  lastVotedAt: Date;
}

/**
 * Every explanation a reader has voted down, worst-hit first by recency.
 *
 * NEWEST FIRST MEANS NEWEST VOTE, NOT NEWEST ANSWER. The operator is reading a
 * complaint queue: an answer written months ago that was voted down this morning
 * is the one to look at, and ordering by the ledger row's own `createdAt` would
 * bury it under freshly written rows nobody has judged.
 *
 * A ROW APPEARS AS SOON AS IT HAS ONE DOWN-VOTE, with no minimum and no score
 * threshold. Nothing automatic hangs off this list (M194 decision 8), so the
 * cost of showing a row too early is a person reading one extra line, and the
 * cost of hiding it is a signal nobody sees. The `up` count is beside it so the
 * reader can tell a disputed answer from a rejected one.
 *
 * THERE IS NO PAGED VARIANT, AND THAT IS A DECISION. The translation list has
 * one because an API endpoint serves it; this list has no endpoint and no CLI
 * command, by the governance rule in this file's header, so a second statement
 * would exist only to be called by something that must not exist.
 *
 * @param db The database handle.
 * @param limit How many rows to return.
 * @returns the answers, with their question and their direction.
 */
export async function listDownVotedExplanations(
  db: DictionaryDb,
  limit: number,
): Promise<DownVotedExplanationView[]> {
  return db
    .select({
      explanationId: explanations.id,
      question: explanations.question,
      from: explanations.fromLanguageCode,
      to: explanations.toLanguageCode,
      up: UP_COUNT,
      down: DOWN_COUNT,
      lastVotedAt: sql<Date>`max(${explanationVotes.updatedAt})`,
    })
    .from(explanationVotes)
    // ONE JOIN, ONTO THE LEDGER, AND NOTHING ELSE. Reaching further would put
    // the question and the person who asked it on the same screen.
    .innerJoin(explanations, eq(explanations.id, explanationVotes.explanationId))
    // The grouping is what removes the account column from the answer. Every
    // selected expression is either grouped or aggregated, so no row that leaves
    // this statement can be traced back to one reader.
    .groupBy(explanations.id, explanations.question, explanations.fromLanguageCode, explanations.toLanguageCode)
    .having(sql`count(*) filter (where ${explanationVotes.value} = -1) > 0`)
    .orderBy(desc(sql`max(${explanationVotes.updatedAt})`))
    .limit(limit);
}
