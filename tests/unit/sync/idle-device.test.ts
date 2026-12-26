/**
 * A tab that stays open while something happens to its account on another device.
 *
 * THE GUARANTEE. The tab finds out when the reader comes back to it, with the one request that it sends for a
 * visit anyway, and then it goes quiet. What waited here is still here, still this account's, and goes out after
 * the next sign-in. With the real scheduler, sync client and store. Only the network and the time are stand-ins.
 */
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, it, mock } from 'node:test';
import assert from 'node:assert/strict';

import { readerStateOf } from '#app/hooks/use-effective-user-id';
import { readDeviceAccount, readSignedInHint, replaceSignedInHint } from '#app/lib/auth/signed-in-hint';
import { emptyDatabaseOf } from '#app/lib/store/account-databases';
import { appDevice, OPEN_DATABASE } from '#app/lib/store/app-device';
import { settleReader } from '#app/lib/sync/client/settle-reader';
import { getSyncStatus } from '#app/lib/sync/client/status';
import { BETWEEN_VISITS_MS, countAsVisit, startSyncScheduler } from '#app/lib/sync/scheduler';
import { clearSyncSession, getSyncSession, setSyncSession } from '#app/lib/sync/sync-session';
import { list } from '../store/fixtures';
import { until } from '../until';
import { FakePage, installLocalStorage } from './browser';
import { FakeServer } from './fake-server';

const ME = 4;
const { store } = appDevice;
const page = new FakePage();
let server: FakeServer;
let stop: () => void = () => undefined;

beforeEach(async () => {
  mock.timers.enable({ apis: ['Date'], now: Date.now() });
  installLocalStorage();
  page.install();
  await emptyDatabaseOf(OPEN_DATABASE);
  await store.device.adopt(ME);
  server = new FakeServer();
  server.cookieUser = ME;
  globalThis.fetch = server.fetch;
  replaceSignedInHint(ME);
  setSyncSession({ userId: ME });
  stop = startSyncScheduler();
  await store.rows.lists.put(list('old'));
  await until('the first sync', () => server.live(ME).includes('lists/old') && !getSyncStatus().isRunning);
});

afterEach(() => {
  stop();
  clearSyncSession();
  page.remove();
  mock.timers.reset();
});

/** Written while the network is away, so it waits on this device. */
async function writeOffline(): Promise<void> {
  const { fetch } = globalThis;
  globalThis.fetch = () => Promise.reject(new TypeError('Failed to fetch'));
  await store.rows.lists.put(list('waits'));
  await until('the try', () => getSyncStatus().failure !== null && !getSyncStatus().isRunning);
  globalThis.fetch = fetch;
}

describe('the password was changed on another device', () => {
  it('is noticed at the next visit, with one request, and nothing that waits is lost', async () => {
    await writeOffline();
    server.cookieUser = null;
    const before = server.seen.length;
    mock.timers.tick(BETWEEN_VISITS_MS * 10);
    countAsVisit();
    await until('the pause', () => getSyncSession() === null && !getSyncStatus().isRunning);
    assert.equal(server.seen.length, before + 1);
    assert.equal(readSignedInHint()?.pause?.reason, 'expired');
    assert.equal(await store.device.owner(), ME);
    assert.equal(await store.device.unsentCount(), 1);
    assert.deepEqual(server.live(ME), ['lists/old']);

    mock.timers.tick(BETWEEN_VISITS_MS);
    page.focus();
    countAsVisit();
    assert.equal(server.seen.length, before + 1, 'and nothing asks again');

    server.cookieUser = ME;
    await settleReader({ isKnown: true, userId: ME, goneUserId: null });
    setSyncSession({ userId: ME });
    await until('the sync', () => server.live(ME).includes('lists/waits') && !getSyncStatus().isRunning);
    assert.equal(await store.device.unsentCount(), 0);
  });
});

describe('the account was deleted on another device', () => {
  it('leaves what waits on this device, for nobody', async () => {
    await writeOffline();
    server.cookieUser = null;
    mock.timers.tick(BETWEEN_VISITS_MS * 10);
    page.focus();
    await until('the pause', () => getSyncSession() === null && !getSyncStatus().isRunning);
    await settleReader({ isKnown: true, userId: null, goneUserId: ME });
    assert.equal(readerStateOf({ userId: null, deviceUserId: readDeviceAccount()?.userId ?? null }), 'guest');
    assert.equal(await store.device.isLeftOver(), true);
    assert.deepEqual((await store.rows.lists.list()).map(({ id }) => id).toSorted(), ['old', 'waits']);
  });
});
