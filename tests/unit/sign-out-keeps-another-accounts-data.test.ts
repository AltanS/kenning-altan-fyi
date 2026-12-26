/**
 * Signing out of a device that holds the rows of ANOTHER account: they stay, they stay that account's, and
 * none of them goes to the account that signs out.
 *
 * What a sign-out does to the reader's own rows is in tests/unit/store/sign-out-wipe.test.ts.
 */
import 'fake-indexeddb/auto';
import { beforeEach, describe, it, mock } from 'node:test';
import assert from 'node:assert/strict';

import { list } from './store/fixtures';
import { installLocalStorage } from './sync/browser';
import { FakeServer } from './sync/fake-server';

mock.module('#app/services/session.server', { namedExports: { destroyUserSession: () => Promise.resolve('cookie=') } });
const reported: unknown[] = [];
mock.module('#app/lib/report-error', { namedExports: { reportError: (cause: unknown) => void reported.push(cause) } });

const { clientAction } = await import('#app/routes/sign-out');
const { confirmSignedInHint, readDeviceAccount, readSignedInHint, replaceSignedInHint, setSyncPause } = await import(
  '#app/lib/auth/signed-in-hint'
);
const { getSyncSession, setSyncSession } = await import('#app/lib/sync/sync-session');
const { appStore } = await import('#app/lib/store/app-store');

const OWNER = 3;
const GUEST = 9;
let server: FakeServer;
/** Whether the page still had a session when the server action ran. That action throws the redirect, so it has to be last. */
let sessionAtTheEnd: ReturnType<typeof getSyncSession> | 'not run' = 'not run';

beforeEach(async () => {
  installLocalStorage();
  reported.length = 0;
  sessionAtTheEnd = 'not run';
  server = new FakeServer();
  server.cookieUser = GUEST;
  globalThis.fetch = server.fetch;
  await appStore.device.adopt(OWNER);
  await appStore.rows.lists.put(list('a'));
});

async function signOut(): Promise<void> {
  // SAFETY: `clientAction` reads only `serverAction` from its args.
  await clientAction({
    serverAction: () => {
      sessionAtTheEnd = getSyncSession();
      return Promise.resolve(new Response(null, { status: 302 }));
    },
  } as never);
}

async function assertStillTheOwners(): Promise<void> {
  assert.equal(sessionAtTheEnd, null);
  assert.equal(await appStore.device.owner(), OWNER);
  assert.equal((await appStore.rows.lists.list()).length, 1);
  assert.equal(await appStore.device.unsentCount(), 1);
  assert.deepEqual([...server.accounts.keys()], [], 'no row reached any account');
  assert.equal(readSignedInHint(), null);
  assert.deepEqual(readDeviceAccount()?.userId, OWNER);
  assert.deepEqual(reported, []);
}

describe('signing out of a device that holds the rows of another account', () => {
  it('sends no request at all when the page knows it', async () => {
    replaceSignedInHint(OWNER);
    setSyncPause('other-account');
    setSyncSession({ userId: GUEST });
    await signOut();
    await assertStillTheOwners();
    assert.deepEqual(server.seen, []);
  });

  it('sends no row when only the last sync finds out', async () => {
    replaceSignedInHint(OWNER);
    setSyncSession({ userId: OWNER });
    await signOut();
    await assertStillTheOwners();
    assert.equal(server.seen.length, 1, 'the refused one');
  });

  it('sends no row when the hint is wrong too', async () => {
    replaceSignedInHint(GUEST);
    setSyncSession({ userId: GUEST });
    await signOut();
    await assertStillTheOwners();
    assert.deepEqual(server.seen, []);
  });

  it('the next sign-in still finds out whose rows these are', async () => {
    replaceSignedInHint(OWNER);
    await signOut();
    assert.equal(confirmSignedInHint(GUEST), 'other-account');
    assert.equal(readSignedInHint()?.pause?.reason, 'other-account');
    await signOut();
    assert.equal(confirmSignedInHint(OWNER), 'confirmed');
    assert.deepEqual(readSignedInHint(), { userId: OWNER });
  });
});
