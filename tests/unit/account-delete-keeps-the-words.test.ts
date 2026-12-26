/**
 * Deleting the account on `/account`: the words stay on this device and belong to nobody, but only when the
 * server really deleted the account. Every other end leaves the device as it is.
 *
 * Both halves of the route run here, one behind the other as in the app, so a change of the answer on the
 * server side cannot slip past the client side. Only the account services and the network are stand-ins.
 */
import 'fake-indexeddb/auto';
import { beforeEach, describe, it, mock } from 'node:test';
import assert from 'node:assert/strict';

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
mock.module('#app/utils/toast.server', {
  namedExports: { redirectWithToast: async (url: string) => new Response(null, { status: 302, headers: { Location: url } }) },
});
const reported: unknown[] = [];
mock.module('#app/lib/report-error', { namedExports: { reportError: (cause: unknown) => void reported.push(cause) } });

const { action, clientAction } = await import('#app/routes/account');
const { readDeviceAccount, replaceSignedInHint } = await import('#app/lib/auth/signed-in-hint');
const { appDevice } = await import('#app/lib/store/app-device');
const { getSyncSession, setSyncSession } = await import('#app/lib/sync/sync-session');

const { store } = appDevice;

beforeEach(async () => {
  installLocalStorage();
  cookieUser = ME;
  reported.length = 0;
  replaceSignedInHint(ME);
  setSyncSession({ userId: ME });
  if ((await store.device.owner()) === null) await store.device.adopt(ME);
  await store.rows.lists.put(list('a'));
});

type Fields = Record<string, string>;
type Answer = Awaited<ReturnType<typeof action>>;

/** React Router throws a redirect of the server at the client action, and hands data back. */
async function answerOf(request: Request): Promise<Answer> {
  // SAFETY: `action` reads only `request` from its args.
  const answer = await action({ request } as never);
  if (answer instanceof Response) throw answer;
  return answer;
}

async function post(fields: Fields, serverAction = answerOf) {
  const request = new Request('https://kenning.test/account', { method: 'POST', body: new URLSearchParams(fields) });
  // SAFETY: `clientAction` reads only these two from its args.
  return clientAction({ request, serverAction: () => serverAction(request) } as never);
}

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
}

describe('deleting the account', () => {
  it('keeps the words, and they belong to nobody from then on', async () => {
    assert.equal(await redirectAfter({ intent: 'delete', deleteCurrent: PASSWORD }), '/');
    assert.equal(await store.device.owner(), null);
    assert.equal(readDeviceAccount(), null);
    assert.equal(getSyncSession(), null);
    assert.equal((await store.rows.lists.list()).length, 1);
    assert.deepEqual(reported, []);
  });

  it('changes nothing on this device after a wrong password, and passes the sentence on', async () => {
    const answer = await post({ intent: 'delete', deleteCurrent: 'a guess' });
    assert.ok(answer !== undefined && 'error' in answer);
    assert.equal(answer.status, 'delete-wrong-password');
    await assertStillTheReaders();
  });

  it('changes nothing when the session had ended, because then the account is still there', async () => {
    cookieUser = null;
    assert.equal(await redirectAfter({ intent: 'delete', deleteCurrent: PASSWORD }), '/sign-in');
    await assertStillTheReaders();
  });

  it('changes nothing when the network is gone, and says so', async () => {
    await assert.rejects(post({ intent: 'delete', deleteCurrent: PASSWORD }, lostNetwork), TypeError);
    await assertStillTheReaders();
  });

  it('changes nothing when the server fails', async () => {
    await assert.rejects(post({ intent: 'delete', deleteCurrent: PASSWORD }, brokenServer));
    await assertStillTheReaders();
  });

  it('still takes the reader on when this device cannot let go of the rows', async () => {
    const detach = mock.method(store.device, 'detach', () => Promise.reject(new Error('the disk is broken')));
    assert.equal(await redirectAfter({ intent: 'delete', deleteCurrent: PASSWORD }), '/');
    detach.mock.restore();
    assert.equal(reported.length, 1);
    assert.deepEqual(readDeviceAccount(), { userId: ME }, 'and the device still knows whose rows these are');
  });
});

describe('changing the password', () => {
  it('leaves the device alone, wherever the server sends the reader', async () => {
    assert.equal(await redirectAfter({ current: PASSWORD, next: 'a', nextConfirm: 'a' }), '/account');
    await assertStillTheReaders();
    await assert.rejects(post({ current: PASSWORD, next: 'a', nextConfirm: 'a' }, sentHome));
    await assertStillTheReaders();
  });
});
