/**
 * Signing out with the box "Also delete my words from this browser".
 *
 * The words go at once, with or without a network. They stay when more would be lost than the dialog has said,
 * and when the page shows the words of somebody else. What a sign-out without the box does is in
 * sign-out-wipe.test.ts.
 */
import 'fake-indexeddb/auto';
import { beforeEach, describe, it, mock } from 'node:test';
import assert from 'node:assert/strict';

import type { Goodbye } from '#app/lib/shell/farewell';
import { list } from './fixtures';
import { installDocument, installLocalStorage } from '../sync/browser';
import { FakeServer } from '../sync/fake-server';

mock.module('#app/services/session.server', { namedExports: { destroyUserSession: () => Promise.resolve('cookie=') } });
const reported: unknown[] = [];
mock.module('#app/lib/report-error', { namedExports: { reportError: (cause: unknown) => void reported.push(cause) } });
const farewells: Goodbye[] = [];
mock.module('#app/lib/shell/farewell', { namedExports: { sayFarewell: (goodbye: Goodbye) => void farewells.push(goodbye) } });

const { clientAction } = await import('#app/routes/sign-out');
const { needsSecondYes } = await import('#app/components/account/sign-out');
const { readDeviceAccount, readSignedInHint, replaceSignedInHint } = await import('#app/lib/auth/signed-in-hint');
const { owesSignOut } = await import('#app/lib/sync/client/owed-sign-out');
const { countOnlyHere } = await import('#app/lib/sync/client/only-here');
const { setSyncSession } = await import('#app/lib/sync/sync-session');
const { emptyDatabaseOf } = await import('#app/lib/store/account-databases');
const { appDevice, OPEN_DATABASE } = await import('#app/lib/store/app-device');

const ME = 4;
const OTHER = 9;
const { store } = appDevice;
let server: FakeServer;

beforeEach(async () => {
  installLocalStorage();
  server = new FakeServer();
  globalThis.fetch = server.fetch;
  reported.length = 0;
  farewells.length = 0;
  installDocument('app');
  replaceSignedInHint(ME);
  setSyncSession({ userId: ME });
  await emptyDatabaseOf(OPEN_DATABASE);
  await store.device.adopt(ME);
  await store.rows.lists.put(list('a'));
});

type Fields = Record<string, string>;

async function signOut(fields: Fields): Promise<{ to: string | null; isNewDocument: boolean }> {
  const request = new Request('https://kenning.test/sign-out', { method: 'POST', body: new URLSearchParams(fields) });
  const { headers } = await clientAction({ request });
  return { to: headers.get('Location'), isNewDocument: headers.has('X-Remix-Reload-Document') };
}

const box = (mayLose: number, userId = ME) => ({ words: 'delete', userId: String(userId), mayLose: String(mayLose) }) satisfies Fields;

const lists = async (): Promise<number> => (await store.rows.lists.list()).length;

describe('a sign-out with the box', () => {
  it('sends the last edits, deletes the words here, and leaves those of the account', async () => {
    assert.deepEqual(await signOut(box(1)), { to: '/', isNewDocument: true });
    assert.equal(await lists(), 0);
    assert.deepEqual(server.live(ME), ['lists/a']);
    assert.deepEqual([await store.device.owner(), readDeviceAccount(), server.cookieUser], [null, null, null]);
    assert.deepEqual(reported, []);
    assert.deepEqual(farewells, [{ farewell: 'signed-out-words-deleted', isNewDocument: true }]);
  });

  it('deletes them at once without a network, and the cookie goes later', async () => {
    server.intercept = () => 'no-network';
    await signOut(box(1));
    assert.equal(await lists(), 0);
    assert.equal(owesSignOut(), true);
  });

  it('keeps them when more would be lost than the reader has agreed to, and says where to delete them', async () => {
    server.intercept = () => 'no-network';
    assert.deepEqual(await signOut(box(0)), { to: '/settings#data', isNewDocument: false });
    assert.equal(await lists(), 1);
    assert.deepEqual([readSignedInHint(), readDeviceAccount()?.userId], [null, ME], 'the reader is signed out all the same');
    assert.deepEqual(farewells, [{ farewell: 'signed-out-words-still-here', isNewDocument: false }]);
  });

  it('leads there from the account page too, with a new document, because the router drops the section on that way', async () => {
    installDocument('server');
    server.intercept = () => 'no-network';
    assert.deepEqual(await signOut(box(0)), { to: '/settings#data', isNewDocument: true });
    assert.deepEqual(farewells, [{ farewell: 'signed-out-words-still-here', isNewDocument: true }]);
  });

  it('does not touch the words of somebody else that the page still shows', async () => {
    await signOut(box(5, OTHER));
    assert.equal(await lists(), 1);
    assert.equal(await store.device.owner(), ME);
  });
});

describe('a sign-out that deletes nothing', () => {
  const forms = {
    'the box is off': { words: 'keep', userId: String(ME), mayLose: '1' },
    'the form names nobody': { words: 'delete', userId: '0', mayLose: '1' },
    'the form does not say how much may be lost': { words: 'delete', userId: String(ME), mayLose: 'all' },
    'the form is empty': {},
  } satisfies Record<string, Fields>;
  for (const [name, fields] of Object.entries(forms)) {
    it(`is one where ${name}`, async () => {
      assert.deepEqual(await signOut(fields), { to: '/', isNewDocument: false });
      assert.equal(await lists(), 1);
      assert.equal(readDeviceAccount()?.userId, ME);
      assert.deepEqual(farewells, [{ farewell: 'signed-out', isNewDocument: false }]);
    });
  }

  it('says so on the next page when it started on the account page', async () => {
    installDocument('server');
    assert.deepEqual(await signOut({ words: 'keep' }), { to: '/', isNewDocument: true });
    assert.deepEqual(farewells, [{ farewell: 'signed-out', isNewDocument: true }]);
  });
});

describe('the second question', () => {
  it('comes only when words are deleted that the account does not have', async () => {
    const { unsent } = await countOnlyHere(store.device);
    assert.equal(unsent, 1);
    assert.equal(needsSecondYes({ alsoDelete: true, unsent }), true);
    assert.equal(needsSecondYes({ alsoDelete: false, unsent }), false);
    assert.equal(needsSecondYes({ alsoDelete: true, unsent: 0 }), false);
  });

  it('does not keep a reader signed in when the store cannot count', async () => {
    const broken = { unsentCount: () => Promise.reject(new Error('the disk is broken')), refusedCount: store.device.refusedCount };
    assert.equal((await countOnlyHere(broken)).unsent, 0);
    assert.equal(reported.length, 1);
  });
});
