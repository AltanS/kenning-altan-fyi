/**
 * Sign-out keeps every row, for every way in which the last sync can end.
 *
 * The old `/sign-out` tried one last sync, swallowed the failure and deleted the local databases. A reader
 * who signed out on a train lost every edit since the last good sync, and was signed in again at home,
 * because the cookie was still there.
 *
 * Everything here is the code of the app: the route, the sync client and the store. Only the network and
 * the server's session module are stand-ins.
 */
import 'fake-indexeddb/auto';
import { beforeEach, describe, it, mock } from 'node:test';
import assert from 'node:assert/strict';

import { list } from './fixtures';
import { installDocument, installLocalStorage } from '../sync/browser';
import { FakeServer, json, type Interceptor } from '../sync/fake-server';

mock.module('#app/services/session.server', { namedExports: { destroyUserSession: () => Promise.resolve('cookie=') } });
const reported: unknown[] = [];
mock.module('#app/lib/report-error', { namedExports: { reportError: (cause: unknown) => void reported.push(cause) } });

const { clientAction } = await import('#app/routes/sign-out');
const { readDeviceAccount, readSignedInHint, replaceSignedInHint } = await import('#app/lib/auth/signed-in-hint');
const { owesSignOut, payOwedSignOut } = await import('#app/lib/sync/client/owed-sign-out');
const { getSyncSession, setSyncSession } = await import('#app/lib/sync/sync-session');
const { appStore } = await import('#app/lib/store/app-store');
const { OPEN_DATABASE } = await import('#app/lib/store/app-device');
const { KenningDb } = await import('#app/lib/store/db');
const { keyStore } = await import('#app/lib/store/key-store');
const { KEY_PREFIX } = await import('#app/lib/ai/model/gate-rpc');
const { linkGate } = await import('#app/lib/ai/model/gate-link');
const { channelTo, fakeAdapter, GOOD_CHECK } = await import('../ai/gate-fakes');

const ME = 4;
let server: FakeServer;
let edits = 0;

beforeEach(async () => {
  installLocalStorage();
  installDocument('app');
  server = new FakeServer();
  globalThis.fetch = server.fetch;
  reported.length = 0;
  replaceSignedInHint(ME);
  setSyncSession({ userId: ME });
  edits += 1;
  await appStore.rows.lists.put(list(`edit-${edits}`));
});

async function signOut(): Promise<void> {
  assert.equal((await clientAction()).headers.get('Location'), '/');
}

async function assertNothingLost(): Promise<void> {
  assert.equal((await appStore.rows.lists.list()).length, edits);
  assert.equal(readSignedInHint(), null, 'the shell draws a signed-out page');
  assert.equal(readDeviceAccount()?.userId, ME, 'and the device still knows whose rows these are');
  assert.equal((await appStore.kv.get('syncPause'))?.reason, 'signed-out');
  assert.equal(getSyncSession(), null);
}

describe('sign-out', () => {
  it('sends the last edits, and keeps them here too', async () => {
    await signOut();
    await assertNothingLost();
    assert.ok(server.live(ME).includes(`lists/edit-${edits}`));
    assert.equal(await appStore.device.unsentCount(), 0);
    assert.deepEqual([server.cookieUser, owesSignOut()], [null, false]);
  });

  const failures = {
    'the network is gone': () => 'no-network',
    'the answer got lost': () => 'lose-answer',
    'the server answers 500': () => json({ error: 'boom' }, 500),
    'the session is over': () => json({ error: 'unauthorized' }, 401),
    'the cookie names another account': () => json({ error: 'account-mismatch' }, 412),
    'the account is full': () => json({ error: 'account-full' }, 413),
    'there were too many requests': () => json({ error: 'too-fast' }, 429, { 'Retry-After': '60' }),
    'this build is too old': () => json({ error: 'client-too-old' }, 426),
    'the server is too old': () => new Response('<!doctype html>', { status: 404, headers: { 'Content-Type': 'text/html' } }),
    'the server does not like the request': () => json({ error: 'invalid' }, 400),
  } satisfies Record<string, Interceptor>;

  for (const [name, answer] of Object.entries(failures)) {
    it(`keeps every row, unsent, when ${name}, and the cookie goes later`, async () => {
      server.intercept = answer;
      await signOut();
      await assertNothingLost();
      assert.ok((await appStore.device.unsentCount()) > 0);
      assert.deepEqual(reported, []);
      server.intercept = () => undefined;
      assert.equal(await payOwedSignOut(), true);
      assert.deepEqual([server.cookieUser, owesSignOut()], [null, false]);
    });
  }

  it('does not wait for a server that never answers, and keeps every row', async () => {
    globalThis.fetch = (_input, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
      });
    const before = Date.now();
    await signOut();
    assert.ok(Date.now() - before < 5000);
    await assertNothingLost();
    assert.equal(owesSignOut(), true);
  });

  it('brings the edits up after the next sign-in of the same account', async () => {
    server.intercept = () => 'no-network';
    await signOut();
    server.intercept = () => undefined;
    await payOwedSignOut();
    server.cookieUser = ME;
    replaceSignedInHint(ME);
    setSyncSession({ userId: ME });
    const { syncNow } = await import('#app/components/account/sync-client');
    assert.equal(await syncNow(), true);
    assert.ok(server.live(ME).includes(`lists/edit-${edits}`));
    assert.equal(await appStore.device.unsentCount(), 0);
    assert.equal((await appStore.kv.get('syncPause')) ?? null, null);
  });
});

describe('the keys to the models of the learner', () => {
  const keysIn = (database: string) => keyStore({ database, target: 'openrouter' });

  async function keptKeys(): Promise<number> {
    const db = new KenningDb({ name: OPEN_DATABASE });
    try {
      return await db.kv.where('key').startsWith(KEY_PREFIX).count();
    } finally {
      db.close();
    }
  }

  /** A gate that keeps its key on this device, as "Stay connected" does. */
  function openGate() {
    const { makeAdapter, keys } = fakeAdapter();
    const { openChannel, channels } = channelTo({ keysIn, makeAdapter });
    const connection = { id: 'c1', provider: 'openrouter', baseUrl: 'https://openrouter.ai/api/v1', target: 'openrouter' } as const;
    return { gate: linkGate({ connection, database: OPEN_DATABASE, openChannel }), channels, keys };
  }

  it('go with a sign-out, also the key of a connection that nobody knows any more, and the words stay', async () => {
    const { gate } = openGate();
    assert.deepEqual(await gate.giveKey('planted-key-0123456789', { stay: true }), GOOD_CHECK);
    await keysIn(OPEN_DATABASE).write('lost', 'planted-key-0123456789');
    assert.equal(await keptKeys(), 2);

    await signOut();

    assert.equal(await keptKeys(), 0);
    await assertNothingLost();
  });

  it('go out of the memory of every gate too, so that none can write its key back', async () => {
    const { gate, channels, keys } = openGate();
    await gate.giveKey('planted-key-0123456789', { stay: false });
    assert.deepEqual(keys, ['planted-key-0123456789']);

    await signOut();

    assert.deepEqual([channels.map((channel) => channel.isStopped()), gate.state()], [[true], null]);
    await gate.check();
    assert.equal(keys.at(-1), null, 'the next gate has a key');
    assert.equal(await keptKeys(), 0);
  });

  it('go also when there is no network', async () => {
    await openGate().gate.giveKey('planted-key-0123456789', { stay: true });
    server.intercept = () => 'no-network';

    await signOut();

    assert.equal(await keptKeys(), 0);
  });
});
