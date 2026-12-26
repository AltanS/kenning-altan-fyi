/**
 * One refused session means one refused request, with the real scheduler, the real sync client and the
 * real store. Only the network is a stand-in, so "a request" is a request.
 *
 * The old scheduler never saw the 401 of the real path. Every focus, every "online" and every edit sent the
 * same refused request again.
 */
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, it, mock } from 'node:test';
import assert from 'node:assert/strict';

import { list } from './store/fixtures';
import { FakePage, installLocalStorage } from './sync/browser';
import { FakeServer, json } from './sync/fake-server';
import { quiet, until } from './until';

/** Must stay empty: an ended session is a state, not a fault. */
const reported: unknown[] = [];
mock.module('#app/lib/report-error', { namedExports: { reportError: (cause: unknown) => void reported.push(cause) } });

const { AFTER_WRITE_MS, startSyncScheduler } = await import('#app/lib/sync/scheduler');
const { readSignedInHint, replaceSignedInHint, setSyncPause } = await import('#app/lib/auth/signed-in-hint');
const { clearSyncSession, getSyncSession, setSyncSession } = await import('#app/lib/sync/sync-session');
const { getSyncStatus } = await import('#app/lib/sync/client/status');
const { appStore } = await import('#app/lib/store/app-store');

const page = new FakePage();
let server: FakeServer;
let stop: () => void = () => undefined;

beforeEach(async () => {
  installLocalStorage();
  page.install();
  reported.length = 0;
  server = new FakeServer();
  server.cookieUser = 1;
  globalThis.fetch = server.fetch;
  replaceSignedInHint(1);
  await appStore.rows.lists.put(list('a'));
});

afterEach(() => {
  stop();
  clearSyncSession();
  page.remove();
});

/** Long enough for a sync that would start by itself, at once or after a write. */
function noMore(): Promise<void> {
  return quiet(AFTER_WRITE_MS + 100);
}

function untilSynced(row: string): Promise<void> {
  return until(`the sync of ${row}`, () => server.live(1).includes(row) && !getSyncStatus().isRunning);
}

async function tryEverything(): Promise<void> {
  page.goOnline();
  page.show();
  await appStore.rows.lists.put(list('a', 'An edit'));
  await noMore();
}

describe('one refused request', () => {
  for (const [status, reason] of [[401, 'expired'], [412, 'other-account']] as const) {
    it(`${status} pauses sync as '${reason}', and nothing asks again`, async () => {
      server.intercept = () => json({ error: 'refused' }, status);
      setSyncSession({ userId: 1 });
      stop = startSyncScheduler();
      await until('the pause', () => getSyncSession() === null && !getSyncStatus().isRunning);
      assert.equal(server.seen.length, 1);
      assert.deepEqual([readSignedInHint()?.userId, readSignedInHint()?.pause?.reason], [1, reason]);

      await tryEverything();
      assert.equal(server.seen.length, 1);
      assert.deepEqual(reported, []);
    });
  }
});

describe('a pause in the hint', () => {
  it('holds back a page that still has a session', async () => {
    setSyncPause('expired');
    setSyncSession({ userId: 1 });
    stop = startSyncScheduler();
    await tryEverything();
    assert.deepEqual(server.seen, []);
    assert.deepEqual(reported, []);
  });
});

describe('a write', () => {
  it('goes to the server by itself', async () => {
    setSyncSession({ userId: 1 });
    stop = startSyncScheduler();
    await untilSynced('lists/a');
    await appStore.rows.lists.put(list('b'));
    await untilSynced('lists/b');
    const requests = server.seen.length;
    await noMore();
    assert.equal(server.seen.length, requests, 'and then it is quiet');
    assert.deepEqual(reported, []);
  });
});
