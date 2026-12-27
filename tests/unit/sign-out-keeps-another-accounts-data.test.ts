/**
 * Signing out of a device that holds the rows of ANOTHER account: they stay, they stay that account's, and
 * none of them goes to the account that signs out. Such a page exists only until the app has opened the
 * database of the other account (tests/unit/sync/accounts-on-one-device.test.ts).
 *
 * What a sign-out does to the reader's own rows is in tests/unit/store/sign-out-wipe.test.ts.
 */
import 'fake-indexeddb/auto';
import { beforeEach, describe, it, mock } from 'node:test';
import assert from 'node:assert/strict';

import { list } from './store/fixtures';
import { installDocument, installLocalStorage } from './sync/browser';
import { FakeServer } from './sync/fake-server';

mock.module('#app/services/session.server', { namedExports: { destroyUserSession: () => Promise.resolve('cookie=') } });
const reported: unknown[] = [];
mock.module('#app/lib/report-error', { namedExports: { reportError: (cause: unknown) => void reported.push(cause) } });

const { clientAction } = await import('#app/routes/sign-out');
const { readDeviceAccount, readSignedInHint, replaceSignedInHint, setSyncPause } = await import('#app/lib/auth/signed-in-hint');
const { getSyncSession, setSyncSession } = await import('#app/lib/sync/sync-session');
const { appStore } = await import('#app/lib/store/app-store');
const { openAccount } = await import('#app/lib/sync/client/open-account');

const SIGN_OUT = '/sign-out';

const OWNER = 3;
const GUEST = 9;
let server: FakeServer;
/** Whether the page still had a session when it told the server. */
let sessionAtTheEnd: ReturnType<typeof getSyncSession> | 'not run' = 'not run';

beforeEach(async () => {
  installLocalStorage();
  installDocument('app');
  reported.length = 0;
  sessionAtTheEnd = 'not run';
  server = new FakeServer();
  server.cookieUser = GUEST;
  server.intercept = ({ path }) => {
    if (path === SIGN_OUT) sessionAtTheEnd = getSyncSession();
    return undefined;
  };
  globalThis.fetch = server.fetch;
  await appStore.device.adopt(OWNER);
  await appStore.rows.lists.put(list('a'));
});

async function signOut(): Promise<void> {
  await clientAction();
}

/** The requests that say something about rows. */
function syncRequests(): number {
  return server.seen.filter(({ path }) => path !== SIGN_OUT).length;
}

async function assertStillTheOwners(): Promise<void> {
  assert.equal(sessionAtTheEnd, null);
  assert.equal(await appStore.device.owner(), OWNER);
  assert.equal((await appStore.rows.lists.list()).length, 1);
  assert.equal(await appStore.device.unsentCount(), 1);
  assert.deepEqual([...server.accounts.keys()], [], 'no row reached any account');
  assert.equal(readSignedInHint(), null);
  assert.equal(server.cookieUser, null);
  assert.deepEqual(reported, []);
}

describe('signing out of a device that holds the rows of another account', () => {
  it('sends no request at all when the page knows it', async () => {
    replaceSignedInHint(OWNER);
    setSyncPause('other-account');
    setSyncSession({ userId: GUEST });
    await signOut();
    await assertStillTheOwners();
    assert.equal(readDeviceAccount()?.userId, OWNER);
    assert.equal(syncRequests(), 0);
  });

  it('sends no row when only the last sync finds out', async () => {
    replaceSignedInHint(OWNER);
    setSyncSession({ userId: OWNER });
    await signOut();
    await assertStillTheOwners();
    assert.equal(readDeviceAccount()?.userId, OWNER);
    assert.equal(syncRequests(), 1, 'the refused one');
  });

  it('sends no row when the hint is wrong too', async () => {
    replaceSignedInHint(GUEST);
    setSyncSession({ userId: GUEST });
    await signOut();
    await assertStillTheOwners();
    assert.equal(syncRequests(), 0);
  });

  it('the next sign-in still finds out whose rows these are, whatever the hint says', async () => {
    const { device } = appStore;
    replaceSignedInHint(GUEST);
    await signOut();
    assert.equal(await openAccount({ userId: OWNER, device, loadAgain: () => assert.fail('it is the right page') }), 'here');
    assert.deepEqual(readSignedInHint(), { userId: OWNER });
    await signOut();
    assert.equal(await openAccount({ userId: GUEST, device, loadAgain: () => undefined }), 'moved');
    assert.equal(await device.owner(), OWNER);
  });
});
