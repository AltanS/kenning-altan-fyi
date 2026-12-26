/**
 * Erase while somebody is signed in. The cookie is still there afterwards, so without a sign-out the next
 * page would bring the copy of the account back, and the reader would think that Erase is broken.
 *
 * A "page" here is a new store object on the database that the app uses, as after a reload.
 */
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, it, mock } from 'node:test';
import assert from 'node:assert/strict';

import { confirmSignedInHint, readSignedInHint, replaceSignedInHint } from '#app/lib/auth/signed-in-hint';
import { setErrorReporter } from '#app/lib/report-error';
import { STORAGE_KEYS } from '#app/lib/shell/contract';
import { appDevice } from '#app/lib/store/app-device';
import { createDeviceStore, type DeviceStore } from '#app/lib/store/dexie-store';
import { STORE_NAME } from '#app/lib/store/ports';
import { eraseDevice } from '#app/lib/sync/client/erase-device';
import { watchOwedSignOut } from '#app/lib/sync/client/owed-sign-out';
import { syncOnce } from '#app/lib/sync/client/sync-once';
import { pauseSync } from '#app/lib/sync/session-pause';
import { clearSyncSession, getSyncSession, setSyncSession } from '#app/lib/sync/sync-session';
import { SYNC_PATHS, type WireRow } from '#app/lib/sync/wire';
import { countingFold, NOW } from '../store/fixtures';
import { FakePage, installLocalStorage } from './browser';
import { FakeServer, type Interceptor } from './fake-server';

const ME = 4;
const SIGN_OUT = '/sign-out';
const copyInAccount: WireRow = { c: 'lists', id: 'a', l: 1, d: 'laptop', u: NOW, del: false, p: { name: 'From the account', languagePair: '' } };
const noNetwork: Interceptor = () => 'no-network';

let server: FakeServer;
let values: Map<string, string>;
const reported: unknown[] = [];
setErrorReporter((cause) => void reported.push(cause));

beforeEach(async () => {
  reported.length = 0;
  await deleteStore();
  values = installLocalStorage();
  server = new FakeServer();
  server.write(ME, [copyInAccount]);
  replaceSignedInHint(ME);
  setSyncSession({ userId: ME });
});

async function deleteStore(): Promise<void> {
  await new Promise((resolve, reject) => {
    const request = indexedDB.deleteDatabase(STORE_NAME);
    request.addEventListener('success', resolve);
    request.addEventListener('error', reject);
  });
}

async function hasStore(): Promise<boolean> {
  return (await indexedDB.databases()).some(({ name }) => name === STORE_NAME);
}

/** The databases themselves are the matter of erase-device.test.ts. */
function erase(): Promise<void> {
  return eraseDevice({ wipe: deleteStore, fetch: server.fetch });
}

/** What the app does at a start: it asks who is signed in, and syncs for them. */
async function nextPage(): Promise<DeviceStore> {
  clearSyncSession();
  const page = createDeviceStore({ fold: countingFold });
  if (server.cookieUser !== null) signInAs(server.cookieUser);
  return page;
}

function signInAs(userId: number): void {
  confirmSignedInHint(userId);
  setSyncSession({ userId });
}

async function lists(page: DeviceStore): Promise<string[]> {
  return (await page.store.rows.lists.list()).map((row) => row.name);
}

function paths(): string[] {
  return server.seen.map(({ path }) => path);
}

describe('Erase while signed in', () => {
  it('ends the session on the server, and leaves no database behind', async () => {
    await erase();
    assert.equal(server.cookieUser, null);
    assert.deepEqual(paths(), [SIGN_OUT]);
    assert.equal(readSignedInHint(), null);
    assert.equal(await hasStore(), false);
  });

  it('asks the server only when the data is gone', async () => {
    const order: string[] = [];
    server.intercept = ({ path }) => void order.push(path);
    await eraseDevice({ wipe: async () => void order.push('wiped'), fetch: server.fetch });
    assert.deepEqual(order, ['wiped', SIGN_OUT]);
  });

  it('also when the store cannot be read, which is a reason to erase it', async () => {
    values.clear();
    values.set(STORAGE_KEYS.erasedAt, '123');
    const get = mock.method(appDevice.store.kv, 'get', () => Promise.reject(new Error('the disk is broken')));
    await erase();
    get.mock.restore();
    assert.equal(server.cookieUser, null);
    assert.equal(reported.length, 1);
  });

  it('asks nothing when nobody is signed in', async () => {
    values.clear();
    await erase();
    assert.deepEqual(server.seen, []);
    assert.equal(await hasStore(), false);
  });
});

const failures = {
  'without a network': noNetwork,
  'with an error page as the answer': () => new Response('<!doctype html>', { status: 502 }),
} satisfies { [name: string]: Interceptor };

for (const [name, failure] of Object.entries(failures)) {
  describe(`Erase while signed in, ${name}`, () => {
    beforeEach(async () => {
      server.intercept = failure;
      await erase();
      server.seen.length = 0;
    });

    it('brings nothing back while the server cannot be told', async () => {
      const page = await nextPage();
      await assert.rejects(syncOnce({ device: page, fetch: server.fetch }), { failure: 'retry-later' });
      await assert.rejects(syncOnce({ device: page, fetch: server.fetch }), { failure: 'retry-later' });
      assert.deepEqual(paths(), [SIGN_OUT, SIGN_OUT], 'and it asks for nothing else');
      assert.deepEqual(await lists(page), []);
      assert.equal(await page.store.device.owner(), null);
    });

    it('signs out as soon as the server answers, and still brings nothing back', async () => {
      server.intercept = () => undefined;
      const page = await nextPage();
      assert.equal(await syncOnce({ device: page, fetch: server.fetch }), false);
      assert.deepEqual(paths(), [SIGN_OUT]);
      assert.equal(server.cookieUser, null);
      assert.deepEqual([getSyncSession(), readSignedInHint()], [null, null]);
      assert.deepEqual(await lists(page), []);
    });

    it('brings the copy back when the reader signs in again, and signs nobody out', async () => {
      server.intercept = () => undefined;
      await syncOnce({ device: await nextPage(), fetch: server.fetch });
      server.cookieUser = ME;
      const page = await nextPage();
      assert.equal(await syncOnce({ device: page, fetch: server.fetch }), true);
      assert.deepEqual(await lists(page), ['From the account']);
      assert.equal(server.count(SIGN_OUT), 1);
      assert.equal(server.cookieUser, ME);
    });

    it('still owes the sign-out after a second Erase, when the page shows nobody any more', async () => {
      assert.equal(readSignedInHint(), null);
      await erase();
      server.intercept = () => undefined;
      const page = await nextPage();
      assert.equal(await syncOnce({ device: page, fetch: server.fetch }), false);
      assert.equal(server.cookieUser, null);
    });
  });
}

describe('a sign-out that is not owed', () => {
  it('is the one that the reader made: signing in again syncs at once', async () => {
    values.set(STORAGE_KEYS.erasedAt, '123');
    const page = await nextPage();
    await pauseSync('signed-out', page.store.kv);
    signInAs(ME);
    assert.equal(await syncOnce({ device: page, fetch: server.fetch }), true);
    assert.equal(server.count(SIGN_OUT), 0);
    assert.equal(server.count(SYNC_PATHS.pull), 1);
  });

  it('but one that never reached the server counts when the reader then erases', async () => {
    await pauseSync('signed-out', (await nextPage()).store.kv);
    assert.equal(readSignedInHint(), null);
    await erase();
    assert.equal(server.cookieUser, null);
  });
});

/** Long enough for a sign-out that nothing holds up. */
async function settle(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 50));
}

describe('a page settles what is owed by itself', () => {
  const browser = new FakePage();
  let stop: (() => void) | null = null;
  let signedOut = 0;

  beforeEach(() => {
    browser.install();
    signedOut = 0;
    globalThis.fetch = server.fetch;
  });
  afterEach(() => {
    stop?.();
    browser.remove();
  });

  async function start(): Promise<void> {
    const { store } = createDeviceStore({ fold: countingFold });
    stop = watchOwedSignOut({ kv: store.kv, onSignedOut: () => void (signedOut += 1) });
    await settle();
  }

  it('when it starts, also when the server has not said yet who is signed in', async () => {
    server.intercept = noNetwork;
    await erase();
    server.intercept = () => undefined;
    await start();
    assert.equal(server.cookieUser, null);
    assert.equal(signedOut, 1);
  });

  it('when the network comes back, once', async () => {
    server.intercept = noNetwork;
    await erase();
    await start();
    assert.equal(signedOut, 0);
    server.intercept = () => undefined;
    browser.goOnline();
    await settle();
    browser.goOnline();
    await settle();
    assert.equal(server.cookieUser, null);
    assert.equal(signedOut, 1);
    assert.equal(server.count(SIGN_OUT), 3, 'Erase, the start and the network');
  });

  it('and costs everybody else nothing, not even an open store', async () => {
    const kv = { get: mock.fn(async () => undefined), set: async () => undefined };
    stop = watchOwedSignOut({ kv, onSignedOut: () => void (signedOut += 1) });
    await settle();
    assert.equal(kv.get.mock.callCount(), 0);
    assert.deepEqual([server.seen.length, signedOut, server.cookieUser], [0, 0, ME]);
  });
});
