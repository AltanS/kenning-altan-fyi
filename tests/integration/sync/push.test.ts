/**
 * What a push stores, what it hands back, and what it refuses.
 */
import { listRow, newReader, read, send } from './harness';

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { and, eq, sql } from 'drizzle-orm';

import type { JsonValue } from '../../../app/lib/json';
import { OWN_COURSE_BYTES } from '../../../app/lib/own-course/format';
import { HISTORY_KEEP } from '../../../app/lib/store/ports';
import { ROW_BYTES, SYNC_LIMITS, type SyncCollection, type WirePayload, type WireRow } from '../../../app/lib/sync/wire';
import { pushRows } from '../../../app/models/sync-rows.server';
import * as pullRoute from '../../../app/routes/api.v2.sync.pull';
import * as pushRoute from '../../../app/routes/api.v2.sync.push';
import { getRawDb } from '../../../drizzle/db';
import { aCourse, aCourseRow, courseOfBytes } from '../../unit/own-course/courses';
import { searchHistory, syncRows, syncUsers, type SelectSyncUser } from '../../../drizzle/schema';
import type { TestUserSession } from '../../fixtures/user-session';
import { pullAnswer, pushAnswer, refusal } from './schemas';


function push(reader: TestUserSession, rows: readonly object[]): Promise<Response> {
  return send(pushRoute, { path: '/api/v2/sync/push', reader, json: { deviceId: 'device-a', epoch: null, rows } });
}

async function accepted(reader: TestUserSession, rows: readonly object[]) {
  const { status, body } = await read(await push(reader, rows), pushAnswer);
  assert.equal(status, 200);
  return body;
}

async function pulled(reader: TestUserSession) {
  const answer = await send(pullRoute, { path: '/api/v2/sync/pull?since=0', method: 'GET', reader });
  return (await read(answer, pullAnswer)).body;
}

function stored(reader: TestUserSession, collection: SyncCollection = 'lists') {
  return getRawDb()
    .select()
    .from(syncRows)
    .where(and(eq(syncRows.userId, reader.userId), eq(syncRows.collection, collection)))
    .orderBy(syncRows.seq);
}

/** The counters of the account must be what the table really holds, or the account limit drifts. */
async function assertCountersMatch(reader: TestUserSession): Promise<void> {
  const db = getRawDb();
  const [real] = await db
    .select({
      rows: sql`count(*) FILTER (WHERE NOT ${syncRows.deleted})`.mapWith(Number),
      tombstones: sql`count(*) FILTER (WHERE ${syncRows.deleted})`.mapWith(Number),
      bytes: sql`sum(coalesce(octet_length(${syncRows.payload}::text), 0) + coalesce(octet_length(${syncRows.seen}::text), 0))`.mapWith(Number),
    })
    .from(syncRows)
    .where(eq(syncRows.userId, reader.userId));
  const [account] = await db.select().from(syncUsers).where(eq(syncUsers.userId, reader.userId));
  assert.deepEqual(
    { rows: account?.rowCount, tombstones: account?.tombstoneCount, bytes: account?.payloadBytes },
    real,
  );
}

/** Puts the counters of an account at their limits, without a hundred thousand rows. */
async function fill(reader: TestUserSession, counters: Partial<SelectSyncUser>): Promise<void> {
  await getRawDb().update(syncUsers).set(counters).where(eq(syncUsers.userId, reader.userId));
}

/** `s` is what the writer had seen, or anything that a broken client may send for it. */
function listWith({ id, s }: { id: string; s: JsonValue }) {
  return { ...listRow(id), s };
}

function upTo(count: number): number[] {
  return Array.from({ length: count }, (_, index) => index);
}

function deletedList(id: string, l: number): WireRow {
  return { ...listRow(id, { l }), del: true, p: null };
}

const at = Date.UTC(2026, 11, 1, 10);
const word = { lemma: 'Haus', translationSnapshot: 'house', headwordId: null, senseId: null };

/** One complete row of each collection, typed by the contract. */
const samples = {
  lists: { name: 'Kitchen', languagePair: 'de-en' },
  listItems: { ...word, listId: 'list-1', note: '', from: 'de', to: null },
  notes: { headwordId: null, text: 'Grüße, naïve, 日本語, 👋🏽' },
  favorites: { ...word, from: 'de', to: 'en' },
  // A marked meaning stands in headwordId, and it is a concept id of the word list.
  history: { day: '2026-12-01', at, query: 'Haus', from: 'de', to: 'en', headwordId: 'house-building', translation: 'house' },
  documents: { kind: 'room', at, title: 'Bakery', from: 'de', to: 'en', body: { words: [{ term: 'Brot' }] } },
  profile: { kind: 'person', activeLang: 'de', explainIn: 'en', lookupsIn: false },
  items: {
    lang: 'de',
    lemma: 'Haus',
    glossLang: 'en',
    gloss: 'house',
    glossSource: 'list',
    conceptId: null,
    source: 'looked-up',
    entryId: null,
    context: null,
    contextGloss: null,
    contextForm: null,
    addedAt: at,
    lookups: 1,
    lastLookupAt: at,
  },
  reviews: {
    kind: 'answer',
    itemKey: 'item',
    at,
    day: 20_000,
    deviceId: 'device-a',
    exercise: 'gap',
    exerciseId: null,
    verdict: 'correct',
    rating: 'good',
    hintUsed: false,
    retry: false,
  },
} satisfies { [C in SyncCollection]: WirePayload<C> };

const sampleRows = Object.entries(samples).map(([c, p]) => ({ c, id: 'one', l: 1, d: 'device-a', u: at, del: false, p }));

describe('POST /api/v2/sync/push', () => {
  it(
    'stores one row of every collection of the contract, with fields it does not know',
    async () => {
      const reader = await newReader();
      const fromTheFuture = sampleRows.map((row) => ({ ...row, p: { ...row.p, addedNextYear: { deep: [1] } } }));
      const body = await accepted(reader, fromTheFuture);

      assert.deepEqual(body.rejected, []);
      assert.deepEqual({ before: body.before, after: body.after }, { before: 0, after: sampleRows.length });
      const rows = await getRawDb().select().from(syncRows).where(eq(syncRows.userId, reader.userId)).orderBy(syncRows.seq);
      assert.deepEqual(rows.map(({ collection, payload }) => ({ c: collection, p: payload })), fromTheFuture.map(({ c, p }) => ({ c, p })));
      await assertCountersMatch(reader);
    },
  );

  it('keeps the last write, by lamport and then by device id', async () => {
    const reader = await newReader();
    const name = async () => (await stored(reader))[0]?.payload?.name;

    await accepted(reader, [listRow('list', { l: 5, d: 'device-b', name: 'five b' })]);
    await accepted(reader, [listRow('list', { l: 4, d: 'device-z', name: 'four z' })]);
    assert.equal(await name(), 'five b', 'an older stamp loses');
    await accepted(reader, [listRow('list', { l: 5, d: 'device-a', name: 'five a' })]);
    assert.equal(await name(), 'five b', 'the smaller device id loses a tie');
    // Byte order, as the devices compare: every capital letter sorts before every small one.
    await accepted(reader, [listRow('list', { l: 5, d: 'device-Z', name: 'five Z' })]);
    assert.equal(await name(), 'five b', 'the tie does not depend on the collation of the database');
    await accepted(reader, [listRow('list', { l: 5, d: 'device-c', name: 'five c' })]);
    assert.equal(await name(), 'five c', 'the greater device id wins a tie');

    const twice = [listRow('list', { l: 7, name: 'seven' }), listRow('list', { l: 6, name: 'six' })];
    await accepted(reader, twice);
    assert.equal(await name(), 'seven', 'the greatest stamp of one batch wins');
    await assertCountersMatch(reader);
  });

  it('changes nothing when a push is sent again', async () => {
    const reader = await newReader();
    const rows = [listRow('one'), listRow('two')];
    await accepted(reader, rows);
    const before = await stored(reader);
    assert.deepEqual((await accepted(reader, rows)).rejected, []);
    assert.deepEqual(await stored(reader), before);
    await assertCountersMatch(reader);
  });

  it('keeps no content of a deleted row', async () => {
    const reader = await newReader();
    await accepted(reader, [listRow('list')]);
    await accepted(reader, [{ ...listRow('list'), l: 2, del: true, p: null }]);
    const [row] = await stored(reader);
    assert.deepEqual({ deleted: row?.deleted, payload: row?.payload, bytes: row?.payloadBytes }, { deleted: true, payload: null, bytes: 0 });
    await assertCountersMatch(reader);
  });

  it('never changes or deletes a review', async () => {
    const reader = await newReader();
    const review = sampleRows.find(({ c }) => c === 'reviews');
    if (review === undefined) throw new Error('the samples have no review');
    await accepted(reader, [review]);
    await accepted(reader, [{ ...review, l: 9, p: { ...review.p, rating: 'again' } }]);
    const body = await accepted(reader, [{ ...review, l: 10, del: true, p: null }]);
    assert.deepEqual(body.rejected, [{ c: 'reviews', id: 'one', reason: 'insert-only' }]);
    const [row] = await stored(reader, 'reviews');
    assert.equal(row?.payload?.rating, 'good');
  });

  it('stores an own course as it came, and refuses one that is too large or no course', async () => {
    const reader = await newReader();
    const wireOf = ({ id, ...p }: ReturnType<typeof aCourseRow>, l = 1) => ({ c: 'documents', id, l, d: 'device-a', u: at, del: false, p });
    const course = aCourseRow(aCourse(), { from: 'community', version: 1 });
    assert.deepEqual((await accepted(reader, [wireOf(course)])).rejected, []);

    const { id } = course;
    const large = await accepted(reader, [wireOf(aCourseRow(courseOfBytes(OWN_COURSE_BYTES + 1)), 2)]);
    assert.deepEqual(large.rejected, [{ c: 'documents', id, reason: 'too-large' }]);
    const broken = await accepted(reader, [wireOf({ ...course, body: { kind: 'own-course' } }, 3)]);
    assert.deepEqual(broken.rejected, [{ c: 'documents', id, reason: 'invalid' }]);

    const { rows } = await pulled(reader);
    assert.deepEqual(rows.map(({ p }) => p), [wireOf(course).p]);
    await assertCountersMatch(reader);
  });

  it('refuses a bad row by name and stores the rest', async () => {
    const reader = await newReader();
    const good = Array.from({ length: 499 }, (_, index) => listRow(`good ${index}`));
    const nul = await accepted(reader, [...good, listRow('bad', { name: 'pasted\u0000text' })]);
    assert.deepEqual(nul.rejected, [{ c: 'lists', id: 'bad', reason: 'bad-text' }]);
    assert.equal((await stored(reader)).length, 499);

    const list = listRow('x');
    const cases: [reason: string, row: object][] = [
      ['bad-text', listRow('half a pair', { name: 'half \ud83d' })],
      ['bad-text', { ...list, id: 'key', p: { ...list.p, 'a\u0000b': 1 } }],
      ['bad-text', { ...list, id: 'nul in the id\u0000' }],
      ['bad-text', { ...list, id: 'nul in the device', d: 'a\u0000' }],
      ['too-large', listRow('large', { name: 'ü'.repeat(ROW_BYTES.lists / 2) })],
      ['invalid', { ...list, id: 'no name', p: { languagePair: 'de-en' } }],
      ['invalid', { ...list, id: 'local text', p: { ...list.p, local: { gloss: 'from an imported dictionary' } } }],
      ['invalid', { ...list, id: 'live without content', p: null }],
      ['invalid', { ...list, id: 'deleted with content', del: true }],
      ['invalid', { ...list, id: 'lamport', l: SYNC_LIMITS.lamportMax + 1 }],
      ['invalid', { ...list, id: 'fraction', l: 1.5 }],
      ['invalid', { ...list, id: 'time', u: -1 }],
      ['invalid', { ...list, id: 'i'.repeat(SYNC_LIMITS.idChars + 1) }],
      ['invalid', { ...list, id: '' }],
    ];
    const body = await accepted(reader, [...cases.map(([, row]) => row), listRow('still fine')]);
    assert.deepEqual(body.rejected.map(({ reason }) => reason), cases.map(([reason]) => reason));
    assert.deepEqual((await stored(reader)).slice(499).map(({ rowId }) => rowId), ['still fine']);
  });

  it('stores what the writer had seen, and hands it out as it came, also on a deleted row', async () => {
    const reader = await newReader();
    const seen = { 'device-a': [3, 2], legacy: [1] };
    const note = { c: 'notes', d: 'device-b', u: at, del: false, p: samples.notes } as const;
    const gone = { ...note, id: 'gone', l: 5, del: true as const, p: null };
    const sent = [{ ...note, id: 'with', l: 4, s: seen }, { ...gone, s: seen }, { ...note, id: 'first', l: 1, s: {} }, { ...note, id: 'old build', l: 1 }];
    assert.deepEqual((await accepted(reader, sent)).rejected, []);
    const { rows } = await pulled(reader);
    assert.deepEqual(rows.map((row) => [row.id, row.s]), [['with', seen], ['gone', seen], ['first', {}], ['old build', undefined]]);
    assert.equal(Object.hasOwn(rows[3] ?? {}, 's'), false, 'absent and not null, or an older client would refuse the page');
    await assertCountersMatch(reader);

    await accepted(reader, [{ ...note, id: 'with', l: 6 }]);
    const last = (await pulled(reader)).rows.find(({ id }) => id === 'with');
    assert.equal(last?.s, undefined, 'an edit of an older build says nothing, so nothing of before may stand there');
  });

  it('refuses a list of seen versions that is too long or not one, and stores the rest', async () => {
    const reader = await newReader();
    const devices = (count: number) => Object.fromEntries(upTo(count).map((index) => [`device-${index}`, [1]]));
    const bad: [reason: string, seen: JsonValue][] = [
      ['invalid', { a: upTo(SYNC_LIMITS.seenVersions + 1) }],
      ['invalid', devices(SYNC_LIMITS.seenDevices + 1)],
      ['invalid', { ['d'.repeat(SYNC_LIMITS.deviceIdChars + 1)]: [1] }],
      ['invalid', { a: [-1] }],
      ['invalid', { a: [1.5] }],
      ['invalid', { a: [SYNC_LIMITS.lamportMax + 1] }],
      ['invalid', { a: 1 }],
      ['invalid', null],
      ['bad-text', { 'a\u0000': [1] }],
    ];
    const good = [{ a: upTo(SYNC_LIMITS.seenVersions) }, devices(SYNC_LIMITS.seenDevices)];
    const rows = [...bad.map(([, s], index) => listWith({ id: `bad ${index}`, s })), ...good.map((s, index) => listWith({ id: `good ${index}`, s }))];
    const body = await accepted(reader, rows);
    assert.deepEqual(body.rejected.map(({ reason }) => reason), bad.map(([reason]) => reason));
    assert.deepEqual((await stored(reader)).map(({ rowId }) => rowId), ['good 0', 'good 1']);
  });

  it('refuses a row that nests too deep for Postgres, and stores the rest', async () => {
    const reader = await newReader();
    const rows = [listRow('deep', { name: 'DEEP' }), listRow('fine')];
    // Built as text, because `JSON.stringify` runs out of stack on it as well.
    const body = JSON.stringify({ deviceId: 'device-a', epoch: null, rows }).replace(
      '"DEEP"',
      `"DEEP","nested":${'['.repeat(20_000)}${']'.repeat(20_000)}`,
    );
    const answer = await read(await send(pushRoute, { path: '/api/v2/sync/push', reader, body }), pushAnswer);
    assert.deepEqual(answer.body.rejected, [{ c: 'lists', id: 'deep', reason: 'invalid' }]);
    assert.deepEqual((await stored(reader)).map(({ rowId }) => rowId), ['fine']);
  });

  it('keeps text that only looks like a bad character', async () => {
    const reader = await newReader();
    const names = ['\\u0000', '\\\\u0000', '\\ud83d', '👋 \ud83d\ude00', '\ufffd', '\u0001'];
    const body = await accepted(reader, names.map((name, index) => listRow(`name ${index}`, { name })));
    assert.deepEqual(body.rejected, []);
    assert.deepEqual((await stored(reader)).map(({ payload }) => payload?.name), names);
  });

  it('refuses a body it cannot read, and stores nothing of it', async () => {
    const reader = await newReader();
    const path = '/api/v2/sync/push';
    const envelope = { deviceId: 'device-a', epoch: null, rows: [listRow('one')] };
    const bodies: [status: number, error: string, call: { json?: object; body?: BodyInit }][] = [
      [400, 'invalid-body', { body: '{' }],
      [400, 'invalid-body', { body: '' }],
      [400, 'invalid-body', { body: '['.repeat(100_000) }],
      [400, 'invalid-body', { body: new Uint8Array([0x22, 0xff, 0x22]) }],
      [400, 'invalid-body', { json: [] }],
      [400, 'invalid-body', { json: { ...envelope, epoch: 'yesterday' } }],
      [400, 'invalid-body', { json: { ...envelope, rows: [{ ...listRow('one'), c: 'passwords' }] } }],
      [413, 'body-too-large', { json: { ...envelope, rows: Array.from({ length: 501 }, (_, index) => listRow(`${index}`)) } }],
      [413, 'body-too-large', { body: 'x'.repeat(SYNC_LIMITS.pushBytes + 1) }],
    ];
    for (const [status, error, call] of bodies) {
      const answer = await read(await send(pushRoute, { path, reader, ...call }), refusal);
      assert.deepEqual(answer, { status, body: { error } });
    }
    assert.deepEqual(await stored(reader), []);
  });

  it('stops reading a stream that never says how long it is', async () => {
    const reader = await newReader();
    let sent = 0;
    const endless = new ReadableStream<Uint8Array>({
      pull(controller) {
        sent += 65_536;
        controller.enqueue(new Uint8Array(65_536).fill(0x20));
      },
    });
    const response = await send(pushRoute, { path: '/api/v2/sync/push', reader, body: endless });
    assert.deepEqual(await read(response, refusal), { status: 413, body: { error: 'body-too-large' } });
    assert.ok(sent <= SYNC_LIMITS.pushBytes + 3 * 65_536, `it read ${sent} bytes`);
  });

  it('stops at the limit of the account, in rows and in bytes', async () => {
    const limits = [{ rowCount: SYNC_LIMITS.accountRows }, { payloadBytes: SYNC_LIMITS.accountBytes }];
    for (const full of limits) {
      const reader = await newReader();
      await accepted(reader, [listRow('one')]);
      await getRawDb().update(syncUsers).set(full).where(eq(syncUsers.userId, reader.userId));
      const answer = await read(await push(reader, [listRow('two')]), refusal);
      assert.deepEqual(answer, { status: 413, body: { error: 'account-full' } });
      assert.equal((await stored(reader)).length, 1);
    }
  });

  it('lets a full account get smaller, and then grow again', async () => {
    const reader = await newReader();
    await accepted(reader, [listRow('one', { name: 'a long name' }), listRow('two')]);
    await fill(reader, { rowCount: SYNC_LIMITS.accountRows, payloadBytes: SYNC_LIMITS.accountBytes });

    assert.equal((await push(reader, [listRow('three')])).status, 413);
    assert.equal((await push(reader, [listRow('two', { l: 2, name: 'longer' })])).status, 413);
    await accepted(reader, [listRow('one', { l: 2, name: 'short' })]);
    await accepted(reader, [deletedList('one', 3)]);
    // The delete made room for one row, so it is taken, and the next is not.
    await getRawDb().update(syncUsers).set({ payloadBytes: 0 }).where(eq(syncUsers.userId, reader.userId));
    await accepted(reader, [listRow('three')]);
    assert.equal((await push(reader, [listRow('four')])).status, 413);
    assert.deepEqual((await stored(reader)).map(({ rowId }) => rowId), ['two', 'one', 'three']);
  });

  it('counts what the writer had seen, so nobody can store it without end', async () => {
    const reader = await newReader();
    await accepted(reader, [{ ...listRow('one'), s: {} }]);
    await assertCountersMatch(reader);
    await fill(reader, { payloadBytes: SYNC_LIMITS.accountBytes });
    const sameTextMoreSeen = { ...listRow('one', { l: 2 }), s: { 'device-a': [1] } };
    assert.deepEqual(await read(await push(reader, [sameTextMoreSeen]), refusal), { status: 413, body: { error: 'account-full' } });
  });

  it('takes the deletion of a short text from a full account, though the names of its versions are longer', async () => {
    const reader = await newReader();
    const gone = (id: string, l: number) => ({ ...deletedList(id, l), s: { 'device-with-a-long-name-0123456789': upTo(20) } });
    await accepted(reader, [{ ...listRow('one'), s: {} }, { ...listRow('two'), s: {} }]);
    await fill(reader, { payloadBytes: SYNC_LIMITS.accountBytes });
    await accepted(reader, [gone('one', 2)]);
    assert.equal((await push(reader, [gone('two', 2), listRow('three')])).status, 413, 'nothing else gets in with it');
    // That has an end too.
    await fill(reader, { payloadBytes: 2 * SYNC_LIMITS.accountBytes });
    assert.equal((await push(reader, [gone('two', 2)])).status, 413);
    assert.deepEqual((await stored(reader)).map(({ rowId, deleted }) => [rowId, deleted]), [['two', false], ['one', true]]);
  });

  it('takes a batch back as a whole when it makes a full account larger', async () => {
    const reader = await newReader();
    const { after } = await accepted(reader, [listRow('one')]);
    await fill(reader, { rowCount: SYNC_LIMITS.accountRows });
    assert.equal((await push(reader, [deletedList('one', 2), listRow('two'), listRow('three')])).status, 413);
    assert.deepEqual((await stored(reader)).map(({ rowId, deleted }) => ({ rowId, deleted })), [{ rowId: 'one', deleted: false }]);
    const [account] = await getRawDb().select().from(syncUsers).where(eq(syncUsers.userId, reader.userId));
    assert.equal(account?.lastSeq, after, 'the refused batch used up numbers');
  });

  it('has a limit for deleted rows too, which nobody can store without end', async () => {
    const reader = await newReader();
    await accepted(reader, [listRow('one')]);
    await fill(reader, { tombstoneCount: SYNC_LIMITS.accountRows });
    assert.equal((await push(reader, [deletedList('never seen', 1)])).status, 413);
    await accepted(reader, [listRow('two')]);
  });

  it('keeps the newest lookups only', async () => {
    const reader = await newReader();
    const lookups: WireRow[] = Array.from({ length: HISTORY_KEEP + 120 }, (_, index) => ({
      c: 'history', id: `lookup ${index}`, l: 1, d: 'device-a', u: at + index, del: false, p: samples.history,
    }));
    for (let start = 0; start < lookups.length; start += SYNC_LIMITS.pushRows) {
      const rows = lookups.slice(start, start + SYNC_LIMITS.pushRows);
      await pushRows(getRawDb(), { userId: reader.userId, epoch: null, rows });
    }
    const kept = await stored(reader, 'history');
    assert.equal(kept.length, HISTORY_KEEP);
    assert.equal(kept[0]?.rowId, 'lookup 120');
    await assertCountersMatch(reader);
  });

  it('counts only living lookups, and keeps a deleted one for the device that was away', async () => {
    const reader = await newReader();
    const lookup = (id: string): WireRow => ({ c: 'history', id, l: 1, d: 'device-a', u: at, del: false, p: samples.history });
    await accepted(reader, [lookup('regretted'), lookup('oldest')]);
    await accepted(reader, [{ c: 'history', id: 'regretted', l: 2, d: 'device-a', u: at, del: true, p: null }]);
    const later = Array.from({ length: HISTORY_KEEP }, (_, index) => lookup(`lookup ${index}`));
    for (let start = 0; start < later.length; start += SYNC_LIMITS.pushRows) {
      const rows = later.slice(start, start + SYNC_LIMITS.pushRows);
      await pushRows(getRawDb(), { userId: reader.userId, epoch: null, rows });
    }
    const kept = await stored(reader, 'history');
    assert.deepEqual([kept.length, kept.filter(({ deleted }) => !deleted).length], [HISTORY_KEEP + 1, HISTORY_KEEP]);
    assert.deepEqual(kept.slice(0, 2).map(({ rowId }) => rowId), ['regretted', 'lookup 0']);
    await assertCountersMatch(reader);
  });

  it('deletes a lookup from the old log too, and only that one', async () => {
    const [reader, other] = await Promise.all([newReader(), newReader()]);
    const db = getRawDb();
    const old = ['Haus', 'Baum'].flatMap((query) =>
      [reader, other].map(({ userId }) => ({ userId, query, fromLanguage: 'de', toLanguage: 'en', at: new Date(at) })),
    );
    await db.insert(searchHistory).values(old);
    // sha256 of day, languages and text, first 16 bytes. Written out, so that a change of the id shows up here.
    const id = await db
      .execute(sql`SELECT 'h:' || left(encode(sha256(decode('323032362d31322d303100646500656e0048617573', 'hex')), 'hex'), 32) AS id`)
      .then(({ rows }) => String(rows[0]?.id));
    await accepted(reader, [{ c: 'history', id, l: 2, d: 'device-a', u: at, del: true, p: null }]);

    const left = await db.select().from(searchHistory).orderBy(searchHistory.id);
    const mine = left.filter(({ userId }) => userId === reader.userId || userId === other.userId);
    assert.deepEqual(
      mine.map(({ userId, query }) => `${userId === reader.userId ? 'reader' : 'other'} ${query}`).toSorted(),
      ['other Baum', 'other Haus', 'reader Baum'],
    );
  });
});
