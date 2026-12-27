/**
 * Deleting the account on `/account`: the words stay on this device and belong to nobody, or they go too when
 * the reader has chosen that. Both only when the server really deleted the account. Every other end leaves the
 * device as it is.
 *
 * Both halves of the route run here, one behind the other as in the app, so a change of the answer on the
 * server side cannot slip past the client side. Only the account services and the network are stand-ins.
 */
import 'fake-indexeddb/auto';
import { beforeEach, describe, it, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createRoutesStub } from 'react-router';

import { ChangePasswordForm, type PasswordResult } from '#app/components/account/change-password-form';
import type { Goodbye } from '#app/lib/shell/farewell';
import { list } from './store/fixtures';
import { installLocalStorage } from './sync/browser';

const ME = 4;
const PASSWORD = 'correct horse';
/** Whom the cookie names. null: the session has ended. */
let cookieUser: number | null = ME;

mock.module('#app/services/auth.server', {
  namedExports: {
    changePassword: async () => ({ status: 'ok', setCookie: 'fresh=1' }),
    deleteAccount: async ({ password }: { password: string }) => ({ status: password === PASSWORD ? 'ok' : 'wrong-password' }),
  },
});
mock.module('#app/middleware/auth', {
  namedExports: { resolveUser: async () => (cookieUser === null ? null : { id: cookieUser, email: 'reader@example.org' }) },
});
const reported: unknown[] = [];
mock.module('#app/lib/report-error', { namedExports: { reportError: (cause: unknown) => void reported.push(cause) } });

const farewells: Goodbye[] = [];
mock.module('#app/lib/shell/farewell', { namedExports: { sayFarewell: (goodbye: Goodbye) => void farewells.push(goodbye) } });

const { action, clientAction, WordsChoice } = await import('#app/routes/account');
const { readDeviceAccount, replaceSignedInHint } = await import('#app/lib/auth/signed-in-hint');
const { emptyDatabaseOf } = await import('#app/lib/store/account-databases');
const { appDevice, OPEN_DATABASE } = await import('#app/lib/store/app-device');
const { getSyncSession, setSyncSession } = await import('#app/lib/sync/sync-session');

const { store } = appDevice;

beforeEach(async () => {
  installLocalStorage();
  cookieUser = ME;
  reported.length = 0;
  farewells.length = 0;
  replaceSignedInHint(ME);
  setSyncSession({ userId: ME });
  // Each case starts on the database of the account, whatever the one before it left there.
  await emptyDatabaseOf(OPEN_DATABASE);
  await store.device.adopt(ME);
  await store.rows.lists.put(list('a'));
});

type Fields = Record<string, string>;

/** React Router throws a redirect of the server at the client action, and hands data back without its headers. */
async function answerOf(request: Request) {
  // SAFETY: `action` reads only `request` from its args.
  const answer = await action({ request } as never);
  if (answer instanceof Response) throw answer;
  return 'data' in answer ? answer.data : answer;
}

async function post(fields: Fields, serverAction = answerOf) {
  const request = new Request('https://kenning.test/account', { method: 'POST', body: new URLSearchParams(fields) });
  // SAFETY: `clientAction` reads only these two from its args.
  return clientAction({ request, serverAction: () => serverAction(request) } as never);
}

/** What the dialog sends. */
const deletion = (words: 'keep' | 'delete', deleteCurrent = PASSWORD) => ({ intent: 'delete', deleteCurrent, userId: String(ME), words });

const lostNetwork = () => Promise.reject(new TypeError('Failed to fetch'));
const brokenServer = () => Promise.reject(new Response(null, { status: 500 }));
const sentHome = () => Promise.reject(new Response(null, { status: 302, headers: { Location: '/' } }));

/** The address of the redirect that the client action passes on. */
async function redirectAfter(fields: Fields): Promise<string | null> {
  try {
    await post(fields);
  } catch (cause) {
    if (cause instanceof Response) return cause.headers.get('Location');
    throw cause;
  }
  throw new Error('There was no redirect.');
}

async function assertStillTheReaders(): Promise<void> {
  assert.equal(await store.device.owner(), ME);
  assert.deepEqual(readDeviceAccount(), { userId: ME });
  assert.deepEqual(getSyncSession(), { userId: ME });
  assert.equal((await store.rows.lists.list()).length, 1);
  assert.deepEqual(farewells, []);
}

describe('deleting the account', () => {
  it('keeps the words, and they belong to nobody from then on', async () => {
    assert.equal(await redirectAfter(deletion('keep')), '/');
    assert.deepEqual([await store.device.owner(), await store.device.isLeftOver()], [null, true]);
    assert.equal(readDeviceAccount(), null);
    assert.equal(getSyncSession(), null);
    assert.equal((await store.rows.lists.list()).length, 1);
    assert.deepEqual(reported, []);
    assert.deepEqual(farewells, [{ farewell: 'account-deleted', isNewDocument: true }]);
  });

  it('deletes them too when the reader has chosen that', async () => {
    assert.equal(await redirectAfter(deletion('delete')), '/');
    assert.deepEqual([await store.device.owner(), await store.device.isLeftOver()], [null, false]);
    assert.deepEqual([readDeviceAccount(), getSyncSession()], [null, null]);
    assert.deepEqual(await store.rows.lists.list(), []);
    assert.deepEqual(reported, []);
    assert.deepEqual(farewells, [{ farewell: 'account-deleted-with-words', isNewDocument: true }]);
  });

  it('asks about it in the dialog, and keeps them when the reader does nothing', () => {
    const off = renderToStaticMarkup(createElement(WordsChoice, { isChecked: false, onChange: () => undefined }));
    assert.match(off, /<label[^>]*>.*type="checkbox"/);
    assert.doesNotMatch(off, /checked=""/);
    // The dialog renders only in a browser. A wrong preset would delete words that nobody meant to delete.
    const source = readFileSync(new URL('../../app/routes/account.tsx', import.meta.url), 'utf8');
    assert.match(source, /\[alsoWords, setAlsoWords\] = useState\(false\)/);
  });

  it('changes nothing on this device after a wrong password, and passes the sentence on', async () => {
    for (const words of ['keep', 'delete'] as const) {
      const answer = await post(deletion(words, 'a guess'));
      assert.ok(answer !== undefined && 'error' in answer);
      assert.equal(answer.status, 'delete-wrong-password');
      await assertStillTheReaders();
    }
  });

  it('changes nothing when the session had ended, because then the account is still there', async () => {
    cookieUser = null;
    assert.equal(await redirectAfter(deletion('delete')), '/sign-in');
    await assertStillTheReaders();
  });

  it('changes nothing when the network is gone, and says so', async () => {
    await assert.rejects(post(deletion('delete'), lostNetwork), TypeError);
    await assertStillTheReaders();
  });

  it('changes nothing when the server fails', async () => {
    await assert.rejects(post(deletion('delete'), brokenServer));
    await assertStillTheReaders();
  });

  for (const words of ['keep', 'delete'] as const) {
    it(`still takes the reader on when this device cannot ${words} the rows`, async () => {
      const owner = mock.method(store.device, 'owner', () => Promise.reject(new Error('the disk is broken')));
      assert.equal(await redirectAfter(deletion(words)), '/');
      owner.mock.restore();
      assert.equal(reported.length, 1);
      assert.deepEqual(readDeviceAccount(), { userId: ME }, 'and the device still knows whose rows these are');
      const farewell = words === 'delete' ? 'account-deleted-words-still-here' : 'account-deleted';
      assert.deepEqual(farewells, [{ farewell, isNewDocument: true }], 'a reader who wanted them gone has to hear that they are not');
    });
  }
});

function form(result?: PasswordResult): string {
  return renderToStaticMarkup(
    createElement(createRoutesStub([{ path: '/', Component: () => createElement(ChangePasswordForm, { result, isPending: false }) }])),
  );
}

describe('changing the password', () => {
  const fields = { current: PASSWORD, next: 'a', nextConfirm: 'a' } satisfies Fields;

  it('leaves the device alone, wherever the server sends the reader', async () => {
    assert.deepEqual(await post(fields), { status: 'password-changed' });
    await assertStillTheReaders();
    await assert.rejects(post(fields, sentHome));
    await assertStillTheReaders();
  });

  it('keeps the reader on the page, with the new cookie, because every older one has ended', async () => {
    const request = new Request('https://kenning.test/account', { method: 'POST', body: new URLSearchParams(fields) });
    // SAFETY: `action` reads only `request` from its args.
    const answer = await action({ request } as never);
    assert.ok(!(answer instanceof Response) && 'init' in answer);
    assert.equal(new Headers(answer.init?.headers).get('Set-Cookie'), 'fresh=1');
  });

  it('is confirmed in the form, for as long as the reader stays there', () => {
    const changed = form({ status: 'password-changed' });
    assert.match(changed, /<output[^>]*>.*Your password is changed\. Other devices are signed out\..*<\/output>/);
    assert.doesNotMatch(changed, /role="alert"/);
    assert.doesNotMatch(form(), /<output|role="alert"/);
  });

  it('says what was wrong when it did not work, and does not confirm it', () => {
    const refused = form({ status: 'wrong-password' });
    assert.match(refused, /role="alert".*Incorrect current password\./);
    assert.doesNotMatch(refused, /<output/);
  });
});
