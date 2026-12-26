/**
 * The votes that readers gave on written study notes, and the list of the notes
 * that were flagged by them.
 *
 * NOTHING WRITES A VOTE ANY MORE. The rows from before are still read, and a vote
 * goes with the account that cast it.
 *
 * THE DATABASE IS A PARAMETER, NEVER AN IMPORT.
 *   `drizzle/db.ts` opens a connection pool at module load, so only the TYPE is
 *   imported and importing this file opens nothing.
 *
 * THE PRIVACY RULE THAT SHAPES THE READS.
 *   A vote row holds an enrichment id and an account id and nothing else, and
 *   `tallyVotes` and `readVotesForAccount` must not widen that. Neither joins to
 *   `headwords`, neither selects a lemma, and neither returns anything that says
 *   WHAT was looked up. `listFlaggedForReview` does join the lemma, and that is
 *   sound for the opposite reason: it starts from the review flag and never
 *   touches the account column, so it names words without naming readers. See the
 *   file comment in `drizzle/schema/votes.ts`.
 */

import { and, desc, eq, inArray, sql } from 'drizzle-orm';

import type { DictionaryDb } from '#app/lib/dictionary/queries.server';
import type { VoteTally } from '#app/lib/votes/score';
import { enrichmentVotes, enrichments, headwords } from '#drizzle/schema';

/** The only two values the check constraint on `enrichment_votes.value` allows. */
export type VoteValue = -1 | 1;

/**
 * The two counted expressions both tallies share.
 *
 * ONE QUERY, NOT TWO. `count(*) filter (where ...)` computes both directions in
 * a single pass over the same index range. Two round trips would also be two
 * MOMENTS: a vote landing between them produces a tally that never existed.
 */
const UP_COUNT = sql<number>`count(*) filter (where ${enrichmentVotes.value} = 1)`.mapWith(Number);
const DOWN_COUNT = sql<number>`count(*) filter (where ${enrichmentVotes.value} = -1)`.mapWith(Number);

/**
 * The up and down counts for one enrichment.
 *
 * @param db The database handle.
 * @param enrichmentId The enrichment to count votes for.
 * @returns both counts, zeroed when nobody has voted.
 */
export async function tallyVotes(db: DictionaryDb, enrichmentId: string): Promise<VoteTally> {
  const [row] = await db
    .select({ up: UP_COUNT, down: DOWN_COUNT })
    .from(enrichmentVotes)
    .where(eq(enrichmentVotes.enrichmentId, enrichmentId));

  return { up: row?.up ?? 0, down: row?.down ?? 0 };
}

export interface ReadVotesForAccountParams {
  enrichmentIds: string[];
  accountId: number;
}

/**
 * Which of these enrichments this reader has already voted on, and how.
 *
 * AN EMPTY LIST RETURNS EARLY, AND THAT IS A CORRECTNESS GUARD.
 *   `inArray(column, [])` renders `in ()`, which Postgres rejects as a syntax
 *   error. An entry page with no cached enrichments is an ordinary page, not an
 *   error, so the empty case is answered without a statement.
 *
 * @param db The database handle.
 * @param params The enrichments on the page, and the reader.
 * @returns a map from enrichment id to that reader's vote. Absent means no vote.
 */
export async function readVotesForAccount(
  db: DictionaryDb,
  params: ReadVotesForAccountParams,
): Promise<Map<string, VoteValue>> {
  const votes = new Map<string, VoteValue>();
  if (params.enrichmentIds.length === 0) return votes;

  const rows = await db
    .select({ enrichmentId: enrichmentVotes.enrichmentId, value: enrichmentVotes.value })
    .from(enrichmentVotes)
    .where(
      and(inArray(enrichmentVotes.enrichmentId, params.enrichmentIds), eq(enrichmentVotes.accountId, params.accountId)),
    );

  for (const row of rows) {
    // `value` is a `smallint`, so Drizzle hands back a plain number. The check
    // constraint already pins it to -1 or 1, so the comparison narrows rather
    // than validates: it exists to produce the literal type without an
    // assertion, and a row that somehow held anything else would read as a
    // down-vote, which is the conservative direction.
    votes.set(row.enrichmentId, row.value === 1 ? 1 : -1);
  }

  return votes;
}

/** One flagged enrichment, as the admin review page renders it. */
export interface FlaggedEnrichmentView {
  enrichmentId: string;
  headwordId: string;
  lemma: string;
  model: string;
  promptVersion: number;
  createdAt: Date;
  up: number;
  down: number;
}

/**
 * The review queue, newest first.
 *
 * The vote table is joined with a LEFT join on purpose. A row can be flagged and
 * then have its votes deleted with the reader's account, and an inner join would
 * make that row vanish from the queue silently. With a left join the counts read
 * zero and the flag is still visible, which is the honest answer: something was
 * flagged and the evidence is gone.
 *
 * @param db The database handle.
 * @param limit How many rows to return.
 * @returns the flagged enrichments with their lemma and vote counts.
 */
export async function listFlaggedForReview(db: DictionaryDb, limit: number): Promise<FlaggedEnrichmentView[]> {
  return (
    db
      .select({
        enrichmentId: enrichments.id,
        headwordId: enrichments.headwordId,
        lemma: headwords.lemma,
        model: enrichments.model,
        promptVersion: enrichments.promptVersion,
        createdAt: enrichments.createdAt,
        up: UP_COUNT,
        down: DOWN_COUNT,
      })
      .from(enrichments)
      .innerJoin(headwords, eq(headwords.id, enrichments.headwordId))
      .leftJoin(enrichmentVotes, eq(enrichmentVotes.enrichmentId, enrichments.id))
      .where(eq(enrichments.flaggedForReview, true))
      // `enrichments.id` is the primary key, so Postgres treats every other
      // selected `enrichments` column as functionally dependent on it and needs no
      // further grouping. `headwords.lemma` comes from the joined table and has no
      // such dependency, so it is grouped explicitly.
      .groupBy(enrichments.id, headwords.lemma)
      .orderBy(desc(enrichments.createdAt))
      .limit(limit)
  );
}
