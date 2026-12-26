/** One sync for the page: whose rows may go out, and what stops the next one. */
import 'fake-indexeddb/auto';
import { beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { readSignedInHint, replaceSignedInHint, setSyncPause } from '#app/lib/auth/signed-in-hint';
import { getSyncStatus } from '#app/lib/sync/client/status';
import { syncOnce } from '#app/lib/sync/client/sync-once';
import { pauseSync } from '#app/lib/sync/session-pause';
import { clearSyncSession, getSyncSession, setSyncSession } from '#app/lib/sync/sync-session';
import { SYNC_PATHS } from '#app/lib/sync/wire';
import { list } from '../store/fixtures';
import { installLocalStorage } from './browser';
import { FakeServer, json } from './fake-server';
import { ME, newDevice } from './phone';

let server: FakeServer;
beforeEach(() => {
  installLocalStorage();
  server = new FakeServer();
  clearSyncSession();
});

function signIn(userId: number): void {
  server.cookieUser = userId;
  replaceSignedInHint(userId);
  setSyncSession({ userId });
}

describe('a sync of this page', () => {
  it('gives the rows of a signed-out reader to the first account, and sends them', async () => {
    const device = newDevice();
    await device.store.rows.lists.put(list('a'));
    assert.equal(await syncOnce({ device, fetch: server.fetch }), false, 'nobody is signed in');
    assert.deepEqual(server.seen, []);

    signIn(ME);
    assert.equal(await syncOnce({ device, fetch: server.fetch }), true);
    assert.equal(await device.store.device.owner(), ME);
    assert.deepEqual(server.live(ME), ['lists/a']);
    assert.equal(getSyncStatus().failure, null);
    assert.notEqual(getSyncStatus().lastSyncedAt, null);
  });

  it('sends nothing for an account that does not own the rows, whatever the hint says', async () => {
    const device = newDevice();
    await device.store.device.adopt(ME);
    await device.store.rows.lists.put(list('a'));
    signIn(9);
    await assert.rejects(syncOnce({ device, fetch: server.fetch }), { failure: 'other-account' });
    assert.deepEqual(server.seen, []);
    assert.deepEqual([readSignedInHint()?.userId, readSignedInHint()?.pause?.reason], [ME, 'other-account']);
    assert.equal(getSyncSession(), null);
    assert.equal(await syncOnce({ device, fetch: server.fetch }), false, 'and it does not try again');
  });

  it('two at once run one after the other, and send each row once', async () => {
    const device = newDevice();
    await device.store.rows.lists.put(list('a'));
    signIn(ME);
    await Promise.all([syncOnce({ device, fetch: server.fetch }), syncOnce({ device, fetch: server.fetch })]);
    assert.equal(server.count(SYNC_PATHS.push), 1);
    assert.equal(server.count(SYNC_PATHS.carryOver), 1);
  });

  it('does not start when the reader signed out while it waited for its turn', async () => {
    const device = newDevice();
    signIn(ME);
    server.intercept = () => {
      clearSyncSession();
      return undefined;
    };
    const [first, second] = [syncOnce({ device, fetch: server.fetch }), syncOnce({ device, fetch: server.fetch })];
    await first;
    assert.equal(await second, false);
    assert.equal(server.count(SYNC_PATHS.pull), 1);
  });

  it('goes on after a pause when the same account is back', async () => {
    const device = newDevice();
    signIn(ME);
    await pauseSync('expired', device.store.kv);
    assert.equal((await device.store.kv.get('syncPause'))?.reason, 'expired');
    signIn(ME);
    await syncOnce({ device, fetch: server.fetch });
    assert.equal(await device.store.kv.get('syncPause'), null);
  });
});

describe('a full account', () => {
  it('stays the last word while only deletes go out', async () => {
    const device = newDevice();
    signIn(ME);
    await syncOnce({ device, fetch: server.fetch, scope: 'deletes' });
    assert.equal(getSyncStatus().failure, 'account-full');
    await syncOnce({ device, fetch: server.fetch });
    assert.equal(getSyncStatus().failure, null);
  });
});

describe('a refusal of the account', () => {
  for (const [status, reason] of [[401, 'expired'], [412, 'other-account']] as const) {
    it(`${status} pauses sync as '${reason}', keeps the rows and names their owner`, async () => {
      const device = newDevice();
      await device.store.rows.lists.put(list('a'));
      signIn(ME);
      server.intercept = () => json({ error: 'refused' }, status);
      await assert.rejects(syncOnce({ device, fetch: server.fetch }), { failure: reason });
      assert.deepEqual([readSignedInHint()?.userId, readSignedInHint()?.pause?.reason], [ME, reason]);
      assert.equal(getSyncSession(), null);
      assert.equal(await syncOnce({ device, fetch: server.fetch }), false);
      assert.equal(server.seen.length, 1);
      assert.equal(await device.store.device.unsentCount(), 1);
    });
  }

  it('an "expired" does not cover up that the rows belong to another account', async () => {
    replaceSignedInHint(ME);
    setSyncPause('other-account');
    await pauseSync('expired', newDevice().store.kv);
    assert.equal(readSignedInHint()?.pause?.reason, 'other-account');
  });

  it('no other failure pauses sync', async () => {
    const device = newDevice();
    for (const status of [400, 409, 413, 426, 429, 500]) {
      signIn(ME);
      server.intercept = () => json({ error: 'account-full', epoch: null }, status);
      await assert.rejects(syncOnce({ device, fetch: server.fetch }));
      assert.deepEqual(readSignedInHint(), { userId: ME }, String(status));
      assert.notEqual(getSyncSession(), null);
    }
  });
});
