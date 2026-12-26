/**
 * Who may reach the synced rows, and in which order a request is refused.
 */
import { DB_HOST, listRow, newReader, read, send } from './harness';

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { eq } from 'drizzle-orm';

import { SYNC_LIMITS } from '../../../app/lib/sync/wire';
import * as languagesRoute from '../../../app/routes/api.v2.headwords.languages';
import * as carryOverRoute from '../../../app/routes/api.v2.sync.carry-over';
import * as pullRoute from '../../../app/routes/api.v2.sync.pull';
import * as pushRoute from '../../../app/routes/api.v2.sync.push';
import { getRawDb } from '../../../drizzle/db';
import { syncRows, users } from '../../../drizzle/schema';
import { pullAnswer, pushAnswer, refusal } from './schemas';

const NO_DATABASE = 'needs a live Postgres: PG_URL';

const routes = [
  { route: pushRoute, path: '/api/v2/sync/push', method: 'POST', wrongMethod: 'GET' },
  { route: pullRoute, path: '/api/v2/sync/pull?since=0', method: 'GET', wrongMethod: 'POST' },
  { route: carryOverRoute, path: '/api/v2/sync/carry-over', method: 'POST', wrongMethod: 'GET' },
  { route: languagesRoute, path: '/api/v2/headwords/languages', method: 'POST', wrongMethod: 'GET' },
] as const;

type Reader = Awaited<ReturnType<typeof newReader>>;

async function pushSameId(reader: Reader, { name, l }: { name: string; l: number }) {
  const json = { deviceId: 'device-a', epoch: null, rows: [listRow('same id', { name, l })] };
  return (await read(await send(pushRoute, { path: '/api/v2/sync/push', reader, json }), pushAnswer)).body;
}

function ask(reader: Reader): Promise<Response> {
  return send(pullRoute, { path: '/api/v2/sync/pull?since=0', method: 'GET', reader });
}

describe('access to the synced rows', () => {
  it('refuses in the order of the contract, on every route', { skip: !DB_HOST ? NO_DATABASE : false }, async () => {
    const [reader, other] = await Promise.all([newReader(), newReader()]);
    const tooOld = { 'X-Kenning-Sync': '1' };
    const forOther = { 'X-Kenning-Expected-User': String(other.userId) };
    for (const { route, path, method, wrongMethod } of routes) {
      const refused = async (call: Parameters<typeof send>[1]) => read(await send(route, call), refusal);

      assert.deepEqual(await refused({ path, method: wrongMethod, headers: tooOld }), { status: 405, body: { error: 'method-not-allowed' } });
      assert.deepEqual(await refused({ path, method, headers: tooOld }), { status: 426, body: { error: 'client-too-old' } });
      assert.deepEqual(await refused({ path, method, headers: { 'X-Kenning-Sync': null } }), { status: 426, body: { error: 'client-too-old' } });
      assert.deepEqual(await refused({ path, method, headers: forOther }), { status: 401, body: { error: 'unauthorized' } });
      // The cookie of one account with the data of another. The body is broken
      // too, and is not looked at.
      const body = method === 'POST' ? '{' : undefined;
      for (const claim of [String(other.userId), null, '0', 'me']) {
        const headers = { 'X-Kenning-Expected-User': claim };
        assert.deepEqual(await refused({ path, method, reader, headers, body }), { status: 412, body: { error: 'account-mismatch' } });
      }
    }
  });

  it('never shows or changes a row of another account', { skip: !DB_HOST ? NO_DATABASE : false }, async () => {
    const [reader, other] = await Promise.all([newReader(), newReader()]);
    const mine = await pushSameId(reader, { name: 'mine', l: 1 });
    const theirs = await pushSameId(other, { name: 'theirs', l: 9 });
    assert.notEqual(mine.epoch, theirs.epoch);

    const path = `/api/v2/sync/pull?since=0&epoch=${mine.epoch}`;
    const { body } = await read(await send(pullRoute, { path, method: 'GET', reader }), pullAnswer);
    assert.deepEqual(body.rows.map(({ p }) => p?.name), ['mine']);
    // The epoch of one account opens nothing in another.
    const crossed = await send(pullRoute, { path, method: 'GET', reader: other });
    assert.equal(crossed.status, 409);
  });

  it('forgets every row with the account', { skip: !DB_HOST ? NO_DATABASE : false }, async () => {
    const reader = await newReader();
    const json = { deviceId: 'device-a', epoch: null, rows: [listRow('one')] };
    await send(pushRoute, { path: '/api/v2/sync/push', reader, json });
    await getRawDb().delete(users).where(eq(users.id, reader.userId));
    assert.deepEqual(await getRawDb().select().from(syncRows).where(eq(syncRows.userId, reader.userId)), []);
  });

  it('slows down one account that asks too often, and no other', { skip: !DB_HOST ? NO_DATABASE : false }, async () => {
    const [busy, quiet] = await Promise.all([newReader(), newReader()]);
    for (let asked = 0; asked < SYNC_LIMITS.requestsPerMinute; asked += 1) {
      assert.equal((await ask(busy)).status, 200);
    }
    const refused = await ask(busy);
    const wait = Number(refused.headers.get('Retry-After'));
    assert.ok(wait > 0 && wait <= 60, `Retry-After: ${wait}`);
    assert.deepEqual(await read(refused, refusal), { status: 429, body: { error: 'too-fast' } });
    assert.equal((await ask(quiet)).status, 200);
  });
});
