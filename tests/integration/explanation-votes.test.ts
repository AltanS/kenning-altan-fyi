/**
 * The votes that readers gave on written explanations, as the operator still reads them.
 *
 * NOTHING IN THE APP WRITES A VOTE ANY MORE: `POST /api/explanation-vote` answers 410,
 * which `tests/unit/no-reader-reaches-a-provider.test.ts` holds. So this file writes its
 * own rows, and it holds what is left:
 *
 *   1. THE DATABASE KEEPS THE ROWS HONEST. One vote per reader and explanation, and no
 *      value but -1 and 1.
 *   2. THE OPERATOR'S LIST NAMES THE QUESTION AND NEVER THE VOTER. That is asserted on
 *      the view's own KEYS rather than on one row's values: a value check would pass the
 *      day somebody adds the column and forgets to fill it for this fixture.
 *
 * THE PRECONDITION IS A REACHABLE DATABASE. `DB_HOST`, nothing else.
 *
 * ISOLATION. Two `explanations` rows and two users, all under ids that exist nowhere
 * else, all deleted in `after()` in foreign-key-safe order.
 */
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { eq, inArray } from 'drizzle-orm';

import { getRawDb, pool, poolInitialized } from '../../drizzle/db';
import { explanationVotes, explanations, users } from '../../drizzle/schema';
import { listDownVotedExplanations } from '../../app/models/explanation-votes.server';

const DB_HOST = process.env.DB_HOST;

const db = getRawDb();

/** Every ledger row this file creates, under ids that exist nowhere else. */
const ANSWERED_ID = randomUUID();
const QUIET_ANSWERED_ID = randomUUID();

/** The direction the fixture is written for. Both codes are served. */
const FROM = 'de';
const TO = 'en';

/** The question the voted row answers, so the operator's list can be matched on it. */
const VOTED_QUESTION = `zz-voted-question-${randomUUID().slice(0, 8)}`;

/**
 * The two readers who voted.
 *
 * REAL ROWS, NOT ARBITRARY IDS. `explanation_votes.accountId` carries a foreign
 * key to `users`, so a vote by a user that does not exist is refused by
 * Postgres. Their ids are whatever `serial` hands out.
 */
let voterAccountId = 0;
let secondVoterAccountId = 0;

/** One throwaway user, so a vote has something to point its foreign key at. */
async function seedAccount(): Promise<number> {
  const [row] = await db
    .insert(users)
    .values({
      email: `zz-explanation-voter-${randomUUID()}@example.invalid`,
      // A fixed non-secret string of the right shape. This file never
      // authenticates; it only needs a row the foreign key can resolve.
      passwordHash: '$2b$10$abcdefghijklmnopqrstuvwxyz012345678901234567890123456789',
      emailVerifiedAt: new Date(),
    })
    .returning({ id: users.id });
  if (!row) throw new Error('failed to seed the fixture user');
  return row.id;
}

before(async () => {
  if (!DB_HOST) return;
  await poolInitialized;

  await db.insert(explanations).values([
    {
      id: ANSWERED_ID,
      fromLanguageCode: FROM,
      toLanguageCode: TO,
      question: VOTED_QUESTION,
      questionNormalized: VOTED_QUESTION,
      status: 'ok',
      answer: { answer: 'a fixture answer', terms: [], contrasts: [], pitfalls: [], related: [], references: [] },
      provider: 'test-fixture',
      model: 'test-model',
      promptVersion: 1,
    },
    // A second answered row that nobody voted down.
    {
      id: QUIET_ANSWERED_ID,
      fromLanguageCode: FROM,
      toLanguageCode: TO,
      question: `zz-quiet-question-${QUIET_ANSWERED_ID}`,
      questionNormalized: `zz-quiet-question-${QUIET_ANSWERED_ID}`,
      status: 'ok',
      answer: { answer: 'a quiet fixture answer', terms: [], contrasts: [], pitfalls: [], related: [], references: [] },
      provider: 'test-fixture',
      model: 'test-model',
      promptVersion: 1,
    },
  ]);

  voterAccountId = await seedAccount();
  secondVoterAccountId = await seedAccount();

  await db.insert(explanationVotes).values([
    { explanationId: ANSWERED_ID, accountId: voterAccountId, value: -1 },
    { explanationId: ANSWERED_ID, accountId: secondVoterAccountId, value: -1 },
    { explanationId: QUIET_ANSWERED_ID, accountId: voterAccountId, value: 1 },
  ]);
});

after(async () => {
  if (!DB_HOST) {
    await pool.end();
    return;
  }

  // Foreign-key-safe order, innermost first. Every predicate names a row this
  // file created and nothing else.
  await db
    .delete(explanationVotes)
    .where(inArray(explanationVotes.explanationId, [ANSWERED_ID, QUIET_ANSWERED_ID]));
  await db.delete(explanations).where(inArray(explanations.id, [ANSWERED_ID, QUIET_ANSWERED_ID]));
  // Last, and after the votes: the vote foreign key cascades, but deleting the
  // accounts first would silently take rows this file wanted to assert on.
  for (const accountId of [voterAccountId, secondVoterAccountId]) {
    if (accountId !== 0) await db.delete(users).where(eq(users.id, accountId));
  }

  await pool.end();
});

describe('the votes in the table', () => {
  it('are one for each reader and explanation', { skip: !DB_HOST ? 'DB_HOST not set' : false }, async () => {
    const again = { explanationId: ANSWERED_ID, accountId: voterAccountId, value: 1 };
    await assert.rejects(db.insert(explanationVotes).values(again), /explanation_votes_explanation_id_account_id_pk/);
  });

  it('are -1 or 1', { skip: !DB_HOST ? 'DB_HOST not set' : false }, async () => {
    const odd = { explanationId: QUIET_ANSWERED_ID, accountId: secondVoterAccountId, value: 7 };
    await assert.rejects(db.insert(explanationVotes).values(odd), /explanation_votes_value_check/);
  });
});

describe("the operator's list", () => {
  it(
    'shows the down-voted question with its pair and no voter',
    { skip: !DB_HOST ? 'DB_HOST not set' : false },
    async () => {
      const listed = await listDownVotedExplanations(db, 100);
      const row = listed.find((candidate) => candidate.explanationId === ANSWERED_ID);

      assert.ok(row !== undefined, "a down-voted explanation is missing from the operator's list");
      assert.equal(listed.some((candidate) => candidate.explanationId === QUIET_ANSWERED_ID), false);
      assert.equal(row.question, VOTED_QUESTION);
      assert.equal(row.from, FROM);
      assert.equal(row.to, TO);
      assert.equal(row.down, 2);
      assert.equal(row.up, 0);

      // THE KEYS, NOT THE VALUES. A row whose account column happened to be
      // empty for this fixture would pass a value check the day somebody adds
      // the column; an exact key set fails the moment one appears.
      assert.deepEqual(
        Object.keys(row).toSorted(),
        ['down', 'explanationId', 'from', 'lastVotedAt', 'question', 'to', 'up'],
        "the operator's list grew a column. It must never carry an account id, a voter name or anything joined " +
          'from the authorship or profile tables: triaging a bad answer must not also say who asked for it.',
      );
    },
  );
});
