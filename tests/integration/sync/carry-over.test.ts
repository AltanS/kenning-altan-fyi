/**
 * The old lookups, questions and rooms reach the synced rows once.
 */
import { DB_HOST, newReader, read, send } from './harness';

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { and, eq } from 'drizzle-orm';
import { z } from 'zod';

import { entryId } from '../../../app/lib/store/entry-id';
import { checkRows, parseEnvelope } from '../../../app/middleware/sync/push-body';
import { pullRows, pushRows } from '../../../app/models/sync-rows.server';
import * as carryOverRoute from '../../../app/routes/api.v2.sync.carry-over';
import { getRawDb } from '../../../drizzle/db';
import { explanationAsks, explanations, rooms, searchHistory, syncRows, syncUsers } from '../../../drizzle/schema';

const NO_DATABASE = 'needs a live Postgres: PG_URL';
const answerSchema = z.strictObject({ state: z.enum(['copied', 'already']), rows: z.number() });

type Reader = Awaited<ReturnType<typeof newReader>>;
const start = Date.UTC(2026, 11, 1, 10);
const run = { provider: 'p', model: 'm', promptVersion: 1 };

async function carryOver(reader: Reader) {
  const response = await send(carryOverRoute, { path: '/api/v2/sync/carry-over', reader });
  return (await read(response, answerSchema)).body;
}

/** 28 lookups, 3 questions and 1 room, the size of a real account, and one lookup of somebody else. */
async function givenAnOldAccount(): Promise<Reader> {
  const [reader, other] = await Promise.all([newReader(), newReader()]);
  const db = getRawDb();
  const { userId } = reader;
  const searches = Array.from({ length: 28 }, (_, index) => ({
    userId,
    query: `word ${index}`,
    translation: `answer ${index}`,
    at: new Date(start + index * 60_000),
    fromLanguage: 'de',
    toLanguage: 'en',
  }));
  await db.insert(searchHistory).values([
    ...searches,
    { userId: other.userId, query: 'a secret', at: new Date(start), fromLanguage: 'de', toLanguage: 'en' },
  ]);

  const askedAt = new Date(start);
  await db.insert(explanationAsks).values(
    ['weil', 'denn', 'doch'].map((word) => ({
      userId,
      question: `${word} ${userId}?`,
      questionNormalized: `${word} ${userId}`,
      fromLanguage: 'de',
      toLanguage: 'en',
      askedAt,
    })),
  );
  const answer = { fromLanguageCode: 'de', toLanguageCode: 'en', question: 'Weil?', questionNormalized: `weil ${userId}`, ...run };
  await db.insert(explanations).values([
    { ...answer, status: 'ok', answer: { answer: 'old' }, createdAt: new Date(start) },
    { ...answer, status: 'ok', answer: { answer: 'new' }, createdAt: new Date(start + 1) },
    { ...answer, status: 'failed', createdAt: new Date(start + 2) },
  ]);

  const room = { userId, termLanguageCode: 'de', glossLanguageCode: 'en', buildDay: '2026-12-01', ...run };
  await db.insert(rooms).values([
    { ...room, topic: 'Bakery', topicNormalized: 'bakery', status: 'ok', content: { title: 'Bakery' } },
    { ...room, topic: 'Broken', topicNormalized: 'broken', status: 'failed' },
  ]);
  return reader;
}

/** The id of a lookup of these fixtures, which all happened on one day. */
function lookupId(query: string): Promise<string> {
  return entryId({ day: '2026-12-01', from: 'de', to: 'en', query });
}

function copied(reader: Reader) {
  return getRawDb().select().from(syncRows).where(eq(syncRows.userId, reader.userId)).orderBy(syncRows.seq);
}

describe('POST /api/v2/sync/carry-over', () => {
  it('copies everything once, also when two devices ask together', { skip: !DB_HOST ? NO_DATABASE : false }, async () => {
    const reader = await givenAnOldAccount();
    const answers = await Promise.all([carryOver(reader), carryOver(reader), carryOver(reader)]);
    assert.deepEqual(answers.toSorted((a, b) => b.rows - a.rows), [
      { state: 'copied', rows: 32 }, { state: 'already', rows: 0 }, { state: 'already', rows: 0 },
    ]);
    assert.deepEqual(await carryOver(reader), { state: 'already', rows: 0 });

    const rows = await copied(reader);
    assert.equal(rows.length, 32);
    assert.ok(rows.every(({ lamport, deviceId }) => lamport === 0 && deviceId === 'legacy'));
    const lookup = await lookupId('word 3');
    const at = start + 3 * 60_000;
    assert.deepEqual(rows.find(({ rowId }) => rowId === lookup)?.payload, {
      day: '2026-12-01', at, query: 'word 3', from: 'de', to: 'en', headwordId: null, translation: 'answer 3',
    });

    const documents = rows.filter(({ collection }) => collection === 'documents');
    assert.deepEqual(
      documents.map(({ payload }) => payload?.body).toSorted((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b))),
      [{ answer: 'new' }, { title: 'Bakery' }, null, null],
    );
    const [account] = await getRawDb().select().from(syncUsers).where(eq(syncUsers.userId, reader.userId));
    assert.deepEqual({ rows: account?.rowCount, seq: account?.lastSeq }, { rows: 32, seq: 32 });
  });

  it('copies rows that a device may send back after a restore', { skip: !DB_HOST ? NO_DATABASE : false }, async () => {
    const reader = await givenAnOldAccount();
    await carryOver(reader);
    const outcome = await pullRows(getRawDb(), { userId: reader.userId, since: 0, epoch: null, limit: 500, maxBytes: 1e6 });
    if (outcome.state !== 'page') throw new Error('the pull must answer a page');
    const sentBack = parseEnvelope(
      JSON.parse(JSON.stringify({ deviceId: 'device-a', epoch: null, rows: outcome.page.rows })),
    );
    if (sentBack === null) throw new Error('the page must make a valid envelope');
    const { accepted, rejected } = checkRows(sentBack.rows);
    assert.deepEqual({ accepted: accepted.length, rejected }, { accepted: 32, rejected: [] });
  });

  it('loses against what a device has written before', { skip: !DB_HOST ? NO_DATABASE : false }, async () => {
    const reader = await givenAnOldAccount();
    const { userId } = reader;
    const own = { c: 'history', l: 1, d: 'device-a', u: start } as const;
    const payload = { day: '2026-12-01', at: start, query: 'word 1', from: 'de', to: 'en', headwordId: null, translation: 'mine' };
    await pushRows(getRawDb(), {
      userId,
      epoch: null,
      rows: [
        { ...own, id: await lookupId('word 1'), del: false, p: payload },
        { ...own, id: await lookupId('word 2'), del: true, p: null },
      ],
    });

    // The deleted lookup has left the old table with the push, so it is not even counted.
    assert.deepEqual(await carryOver(reader), { state: 'copied', rows: 31 });
    const rows = new Map((await copied(reader)).map((row) => [row.rowId, row]));
    assert.equal(rows.get(await lookupId('word 1'))?.payload?.translation, 'mine');
    assert.equal(rows.get(await lookupId('word 2'))?.deleted, true);
    const old = and(eq(searchHistory.userId, userId), eq(searchHistory.query, 'word 2'));
    assert.deepEqual(await getRawDb().select().from(searchHistory).where(old), []);
  });

  it('leaves out what the app cannot show', { skip: !DB_HOST ? NO_DATABASE : false }, async () => {
    const reader = await newReader();
    const { userId } = reader;
    const search = { userId, toLanguage: 'en', at: new Date(start) };
    await getRawDb().insert(searchHistory).values([
      { ...search, query: 'maison', fromLanguage: 'fr' },
      { ...search, query: 'Haus', fromLanguage: 'de', translation: 'older' },
      { ...search, query: ' Haus  ', fromLanguage: 'de', translation: 'newer', at: new Date(start + 1) },
    ]);
    assert.deepEqual(await carryOver(reader), { state: 'copied', rows: 1 });
    assert.deepEqual((await copied(reader)).map(({ payload }) => payload?.translation), ['newer']);
  });

  it('marks an account that has nothing to copy', { skip: !DB_HOST ? NO_DATABASE : false }, async () => {
    const reader = await newReader();
    assert.deepEqual(await carryOver(reader), { state: 'copied', rows: 0 });
    assert.deepEqual(await carryOver(reader), { state: 'already', rows: 0 });
  });
});
