/**
 * The votes that readers gave on translated words, as they are still read.
 *
 * NOTHING IN THE APP WRITES A VOTE ANY MORE: `POST /api/translation-vote` answers 410,
 * which `tests/unit/no-reader-reaches-a-provider.test.ts` holds. So this file writes its
 * own rows, and it holds what is left:
 *
 *   1. ONE VOTE PER READER AND EDGE is the primary key, so no tally counts a person twice.
 *   2. THE CORPUS READ CARRIES THE TALLY, and marks a vote as mine for that reader only.
 *   3. THE OPERATOR'S LIST SHOWS THE WORD WITH ITS PAIR.
 *
 * THE PRECONDITION IS A REACHABLE DATABASE. `DB_HOST`, nothing else.
 *
 * ISOLATION
 *   Every dictionary row this file votes on is created by this file: its own
 *   source, three headwords, three senses and two edges, all under fresh random
 *   UUIDs, and all deleted in `after()` in foreign-key-safe order. No existing
 *   dictionary row is read, written or reused.
 */
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { eq, inArray } from 'drizzle-orm';

import { getRawDb, pool, poolInitialized } from '../../drizzle/db';
import { headwords, senses, sources, translationVotes, translations, users } from '../../drizzle/schema';
import { listTranslationsInto } from '../../app/lib/translation/translations-query.server';
import { listDownVotedTranslations } from '../../app/models/translation-votes.server';

const DB_HOST = process.env.DB_HOST;

const db = getRawDb();

/** Every row this file creates, under ids that exist nowhere else. */
const SOURCE_ID = randomUUID();
const FROM_HEADWORD_ID = randomUUID();
const FROM_SENSE_ID = randomUUID();
const FIRST_TARGET_HEADWORD_ID = randomUUID();
const FIRST_TARGET_SENSE_ID = randomUUID();
const SECOND_TARGET_HEADWORD_ID = randomUUID();
const SECOND_TARGET_SENSE_ID = randomUUID();
const VOTED_EDGE_ID = randomUUID();
const QUIET_EDGE_ID = randomUUID();

/** The direction the fixture is written for. Both codes are served. */
const FROM = 'de';
const TO = 'en';

/** The word the voted edge points at, so the operator's list can be matched on it. */
const VOTED_LEMMA = `zz-voted-${randomUUID().slice(0, 8)}`;

/**
 * The two readers who voted.
 *
 * REAL ROWS, NOT ARBITRARY IDS. `translation_votes.accountId` carries a foreign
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
      email: `zz-translation-voter-${randomUUID()}@example.invalid`,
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

  await db.insert(sources).values({
    id: SOURCE_ID,
    slug: `translation-votes-test-${SOURCE_ID}`,
    name: 'Translation vote test fixture',
    // Served, so the corpus query can see these rows. An unserved licence would
    // make the read cases pass on an empty list, which is no assertion at all.
    licence: 'CC0-1.0',
    attribution: 'test fixture, deleted by this file',
  });

  await db.insert(headwords).values([
    {
      id: FROM_HEADWORD_ID,
      languageCode: FROM,
      lemma: `zz-from-${FROM_HEADWORD_ID}`,
      lemmaNormalized: `zz-from-${FROM_HEADWORD_ID}`,
      sourceId: SOURCE_ID,
    },
    {
      id: FIRST_TARGET_HEADWORD_ID,
      languageCode: TO,
      lemma: VOTED_LEMMA,
      lemmaNormalized: VOTED_LEMMA,
      pos: 'verb',
      sourceId: SOURCE_ID,
    },
    {
      id: SECOND_TARGET_HEADWORD_ID,
      languageCode: TO,
      lemma: `zz-quiet-${SECOND_TARGET_HEADWORD_ID}`,
      lemmaNormalized: `zz-quiet-${SECOND_TARGET_HEADWORD_ID}`,
      pos: 'verb',
      sourceId: SOURCE_ID,
    },
  ]);

  await db.insert(senses).values([
    { id: FROM_SENSE_ID, headwordId: FROM_HEADWORD_ID, sourceId: SOURCE_ID },
    { id: FIRST_TARGET_SENSE_ID, headwordId: FIRST_TARGET_HEADWORD_ID, sourceId: SOURCE_ID },
    { id: SECOND_TARGET_SENSE_ID, headwordId: SECOND_TARGET_HEADWORD_ID, sourceId: SOURCE_ID },
  ]);

  await db.insert(translations).values([
    { id: VOTED_EDGE_ID, fromSenseId: FROM_SENSE_ID, toSenseId: FIRST_TARGET_SENSE_ID, sourceId: SOURCE_ID },
    // A second edge nobody votes on, so "this reader's own vote" can be shown to
    // be per row rather than per answer.
    { id: QUIET_EDGE_ID, fromSenseId: FROM_SENSE_ID, toSenseId: SECOND_TARGET_SENSE_ID, sourceId: SOURCE_ID },
  ]);

  voterAccountId = await seedAccount();
  secondVoterAccountId = await seedAccount();

  await db.insert(translationVotes).values([
    { translationId: VOTED_EDGE_ID, accountId: voterAccountId, value: -1 },
    { translationId: VOTED_EDGE_ID, accountId: secondVoterAccountId, value: -1 },
  ]);
});

after(async () => {
  if (!DB_HOST) {
    await pool.end();
    return;
  }

  // Foreign-key-safe order, innermost first. Every predicate names a row this
  // file created and nothing else.
  await db.delete(translationVotes).where(inArray(translationVotes.translationId, [VOTED_EDGE_ID, QUIET_EDGE_ID]));
  await db.delete(translations).where(inArray(translations.id, [VOTED_EDGE_ID, QUIET_EDGE_ID]));
  await db.delete(senses).where(inArray(senses.id, [FROM_SENSE_ID, FIRST_TARGET_SENSE_ID, SECOND_TARGET_SENSE_ID]));
  await db
    .delete(headwords)
    .where(inArray(headwords.id, [FROM_HEADWORD_ID, FIRST_TARGET_HEADWORD_ID, SECOND_TARGET_HEADWORD_ID]));
  await db.delete(sources).where(eq(sources.id, SOURCE_ID));
  // Last, and after the votes: the vote foreign key cascades, but deleting the
  // accounts first would silently take rows this file wanted to assert on.
  for (const accountId of [voterAccountId, secondVoterAccountId]) {
    if (accountId !== 0) await db.delete(users).where(eq(users.id, accountId));
  }

  await pool.end();
});

describe('the votes in the table', () => {
  it('are one for each reader and edge', { skip: !DB_HOST ? 'DB_HOST not set' : false }, async () => {
    const again = { translationId: VOTED_EDGE_ID, accountId: voterAccountId, value: 1 };
    await assert.rejects(db.insert(translationVotes).values(again), /translation_votes_translation_id_account_id_pk/);
  });
});

describe('translation votes: what a read shows', () => {
  it(
    "carries the edge id, the tally and this reader's own vote back on the corpus read",
    { skip: !DB_HOST ? 'DB_HOST not set' : false },
    async () => {
      const rows = await listTranslationsInto(db, {
        headwordId: FROM_HEADWORD_ID,
        to: TO,
        accountId: voterAccountId,
      });

      const voted = rows.find((row) => row.translationId === VOTED_EDGE_ID);
      assert.ok(
        voted !== undefined,
        'the voted edge is not in the answer, so the id the buttons post is not the id the reader is looking at',
      );
      assert.equal(voted.lemma, VOTED_LEMMA);
      assert.equal(voted.up, 0);
      assert.equal(voted.down, 2, 'the tally did not ride along on the corpus read');
      assert.equal(
        voted.myVote,
        -1,
        "the reader's own vote is missing after a reload, so the buttons come back unpressed and the reader " +
          'votes again',
      );

      const quiet = rows.find((row) => row.translationId === QUIET_EDGE_ID);
      assert.ok(quiet !== undefined);
      assert.equal(quiet.down, 0);
      assert.equal(quiet.myVote, null, 'a vote on one edge marked another edge as voted, so the vote is per answer');
    },
  );

  it('marks nothing as mine when no account is passed', { skip: !DB_HOST ? 'DB_HOST not set' : false }, async () => {
    const rows = await listTranslationsInto(db, { headwordId: FROM_HEADWORD_ID, to: TO });
    const voted = rows.find((row) => row.translationId === VOTED_EDGE_ID);

    assert.ok(voted !== undefined);
    assert.equal(voted.down, 2, 'the shared tally is a property of the answer and must be read for everyone');
    assert.equal(voted.myVote, null, "an anonymous read claimed a vote, so somebody else's button is pressed");
  });

  it(
    "shows the down-voted word on the operator's list, with its pair",
    { skip: !DB_HOST ? 'DB_HOST not set' : false },
    async () => {
      const listed = await listDownVotedTranslations(db, 100);
      const row = listed.find((candidate) => candidate.translationId === VOTED_EDGE_ID);

      assert.ok(
        row !== undefined,
        "a down-voted edge is missing from the operator's list, which is the only place this milestone makes " +
          'the signal readable at all',
      );
      assert.equal(row.lemma, VOTED_LEMMA);
      assert.equal(row.fromLanguageCode, FROM);
      assert.equal(row.toLanguageCode, TO);
      assert.equal(row.down, 2);
      assert.equal(row.up, 0);
    },
  );
});
