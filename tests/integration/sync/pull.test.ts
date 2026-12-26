/**
 * What a pull hands out, page by page, and when it tells a device to start again.
 */
import { cli, listRow, newReader, read, send } from './harness';

import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { describe, it } from 'node:test';

import { eq } from 'drizzle-orm';

import { putBlobIfVersionMatches } from '../../../app/lib/sync/server/blob-store.server';
import { SYNC_LIMITS } from '../../../app/lib/sync/wire';
import { pushRows } from '../../../app/models/sync-rows.server';
import * as pullRoute from '../../../app/routes/api.v2.sync.pull';
import * as pushRoute from '../../../app/routes/api.v2.sync.push';
import { getRawDb } from '../../../drizzle/db';
import { syncUsers } from '../../../drizzle/schema';
import type { TestUserSession } from '../../fixtures/user-session';
import { epochChanged, pullAnswer, pushAnswer, refusal } from './schemas';


function pull(reader: TestUserSession, query: Record<string, string>): Promise<Response> {
  return send(pullRoute, { path: `/api/v2/sync/pull?${new URLSearchParams(query)}`, method: 'GET', reader });
}

async function page(reader: TestUserSession, query: Record<string, string>) {
  const { status, body } = await read(await pull(reader, query), pullAnswer);
  assert.equal(status, 200);
  return body;
}

/** Stores rows and returns the name of the server copy they are in. */
async function given(reader: TestUserSession, ids: readonly string[], name = 'short'): Promise<string> {
  const rows = ids.map((id) => listRow(id, { name }));
  const outcome = await pushRows(getRawDb(), { userId: reader.userId, epoch: null, rows });
  if (outcome.state !== 'applied') throw new Error(`the rows were not stored: ${outcome.state}`);
  return outcome.epoch;
}

function epochRowOf(reader: TestUserSession) {
  return getRawDb().select().from(syncUsers).where(eq(syncUsers.userId, reader.userId));
}

describe('GET /api/v2/sync/pull', () => {
  it('answers a new account with an empty page and writes nothing', async () => {
    const reader = await newReader();
    assert.deepEqual(await page(reader, { since: '0' }), { epoch: null, rows: [], cursor: 0, more: false, blobVersion: 0 });
    assert.deepEqual(await epochRowOf(reader), []);
  });

  it('gives back what was pushed, with deletes, and nothing twice', async () => {
    const reader = await newReader();
    const gone = { ...listRow('gone'), del: true as const, p: null };
    const sent = [listRow('one'), gone];
    const pushed = await read(
      await send(pushRoute, { path: '/api/v2/sync/push', reader, json: { deviceId: 'device-a', epoch: null, rows: sent } }),
      pushAnswer,
    );
    const { epoch } = pushed.body;
    const first = await page(reader, { since: '0', epoch });
    const [one, two] = sent;
    assert.deepEqual(first.rows, [{ ...one, seq: 1 }, { ...two, seq: 2 }]);
    assert.deepEqual({ cursor: first.cursor, more: first.more }, { cursor: 2, more: false });
    assert.deepEqual((await page(reader, { since: '2', epoch })).rows, []);
  });

  it('hands out pages that together hold every row', async () => {
    const reader = await newReader();
    const ids = Array.from({ length: 7 }, (_, index) => `row ${index}`);
    const epoch = await given(reader, ids);
    const first = await page(reader, { since: '0', epoch, limit: '3' });
    const second = await page(reader, { since: String(first.cursor), epoch, limit: '3' });
    const third = await page(reader, { since: String(second.cursor), epoch, limit: '3' });
    assert.deepEqual([first, second, third].map(({ more }) => more), [true, true, false]);
    assert.deepEqual([first, second, third].flatMap(({ rows }) => rows.map(({ id }) => id)), ids);
  });

  it('keeps a page near its byte limit, and passes a full page on', async () => {
    const reader = await newReader();
    const epoch = await given(reader, Array.from({ length: 200 }, (_, index) => `large ${index}`), 'x'.repeat(8000));
    const response = await pull(reader, { since: '0', epoch });
    const bytes = (await response.clone().arrayBuffer()).byteLength;
    assert.ok(bytes <= SYNC_LIMITS.pullBytes, `${bytes} bytes`);
    const { body } = await read(response, pullAnswer);
    assert.ok(body.rows.length > 100 && body.more);
    const rest = await page(reader, { since: String(body.cursor), epoch });
    assert.equal(body.rows.length + rest.rows.length, 200);
  });

  it('counts what the writers had seen as a part of the page', async () => {
    const reader = await newReader();
    const s = Object.fromEntries(Array.from({ length: SYNC_LIMITS.seenDevices }, (_, index) => [`${'字'.repeat(SYNC_LIMITS.deviceIdChars - 1)}${index}`, [SYNC_LIMITS.lamportMax]]));
    const rows = Array.from({ length: SYNC_LIMITS.pullRows }, (_, index) => ({ ...listRow(`row ${index}`, { name: 'x'.repeat(1000) }), s }));
    for (const half of [rows.slice(0, 250), rows.slice(250)]) {
      const pushed = await send(pushRoute, { path: '/api/v2/sync/push', reader, json: { deviceId: 'device-a', epoch: null, rows: half } });
      assert.equal(pushed.status, 200);
    }
    const response = await pull(reader, { since: '0' });
    const bytes = (await response.clone().arrayBuffer()).byteLength;
    assert.ok(bytes <= SYNC_LIMITS.pullBytes, `${bytes} bytes`);
    assert.equal((await read(response, pullAnswer)).body.more, true);
  });

  it('tells a device to start again when it knew another copy', async () => {
    const reader = await newReader();
    const epoch = await given(reader, ['one', 'two']);
    const startAgain: Record<string, string>[] = [
      { since: '1', epoch: randomUUID() },
      // The counter of a restored backup is behind the cursor of the device.
      { since: '3', epoch },
      { since: '1' },
    ];
    for (const query of startAgain) {
      const answer = await read(await pull(reader, query), epochChanged);
      assert.deepEqual(answer, { status: 409, body: { error: 'epoch-changed', epoch } });
    }

    const empty = await newReader();
    const lost = await read(await pull(empty, { since: '4', epoch }), epochChanged);
    assert.deepEqual(lost, { status: 409, body: { error: 'epoch-changed', epoch: null } });
  });

  it('makes every device start again when an operator has restored a backup', async () => {
    const accounts: { reader: TestUserSession; epoch: string }[] = [];
    for (const reader of [await newReader(), await newReader()]) {
      const epoch = await given(reader, ['one', 'two', 'three']);
      accounts.push({ reader, epoch });
      // A device that was behind the backup. Nothing in the numbers tells it.
      assert.equal((await pull(reader, { since: '1', epoch })).status, 200);
    }

    const { code, output } = await cli('account', 'rotate-epochs');
    assert.equal(code, 0, output);
    for (const { reader, epoch } of accounts) {
      const { status, body } = await read(await pull(reader, { since: '1', epoch }), epochChanged);
      assert.equal(status, 409);
      assert.notEqual(body.epoch, epoch);
      const again = await page(reader, { since: '0', epoch: body.epoch ?? '' });
      assert.deepEqual(again.rows.map(({ id }) => id), ['one', 'two', 'three'], 'the rows themselves stay');
    }
  });

  it('refuses a push that names another copy, and names an epoch that stays', async () => {
    // The account has no row at all, as after a restore that lost it.
    const reader = await newReader();
    const json = { deviceId: 'device-a', epoch: randomUUID(), rows: [listRow('one')] };
    const answer = await read(await send(pushRoute, { path: '/api/v2/sync/push', reader, json }), epochChanged);
    assert.equal(answer.status, 409);
    const [account] = await epochRowOf(reader);
    assert.equal(answer.body.epoch, account?.epoch);
    assert.deepEqual((await page(reader, { since: '0', epoch: account?.epoch ?? '' })).rows, []);
  });

  it('says when an old build has written the old document', async () => {
    const reader = await newReader();
    const blob = { userId: reader.userId, payload: {}, sizeBytes: 2 };
    await putBlobIfVersionMatches({ ...blob, baseVersion: 0 });
    assert.equal((await page(reader, { since: '0' })).blobVersion, 1, 'before the first push');
    const epoch = await given(reader, ['one']);
    await putBlobIfVersionMatches({ ...blob, baseVersion: 1 });
    assert.equal((await page(reader, { since: '1', epoch })).blobVersion, 2, 'also when there is no new row');
  });

  it('refuses a query it cannot read, and caps the page size', async () => {
    const reader = await newReader();
    const bad: Record<string, string>[] = [
      {}, { since: '-1' }, { since: '1e3' }, { since: '' }, { since: '99999999999999999999' },
      { since: '0', epoch: 'x' }, { since: '0', limit: '0' },
    ];
    for (const query of bad) {
      assert.deepEqual(await read(await pull(reader, query), refusal), { status: 400, body: { error: 'invalid-query' } });
    }
    await given(reader, Array.from({ length: 500 }, (_, index) => `a ${index}`));
    await given(reader, ['the last']);
    assert.equal((await page(reader, { since: '0', epoch: '', limit: '100000' })).rows.length, SYNC_LIMITS.pullRows);
  });
});
