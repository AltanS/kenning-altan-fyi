/**
 * The session is over: the password was changed on another device, or the account signed out everywhere.
 *
 * THE GUARANTEE. Whoever says who is signed in follows the last answer of the server, a refused sync or
 * `/api/me`. The words stay. Without an answer nothing changes, because offline is not signed out.
 */
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { readerStateOf, signedInUserId } from '#app/hooks/use-effective-user-id';
import { readDeviceAccount, readSignedInHint, replaceSignedInHint, setSyncPause } from '#app/lib/auth/signed-in-hint';
import { meStore, NOTHING_KNOWN, type MeState } from '#app/lib/shell/me-store';
import { emptyDatabaseOf } from '#app/lib/store/account-databases';
import { appDevice, OPEN_DATABASE } from '#app/lib/store/app-device';
import { settleReader } from '#app/lib/sync/client/settle-reader';
import { syncOnce } from '#app/lib/sync/client/sync-once';
import { resolvePausedRibbon } from '#app/lib/sync/paused-ribbon-state';
import { pauseSync } from '#app/lib/sync/session-pause';
import { getSyncSession, setSyncSession } from '#app/lib/sync/sync-session';
import { list } from '../store/fixtures';
import { FakePage, installLocalStorage } from './browser';
import { FakeServer, json } from './fake-server';

const ME = 4;
const READER = { id: ME, email: 'reader@example.test', name: null, isAdmin: false };
const knows = (user: typeof READER | null): MeState => ({ status: 'known', user, signUp: null });
const NOBODY = { isKnown: true, userId: null, goneUserId: null };

const { store } = appDevice;

/** What every screen draws from. */
function shown(me: MeState) {
  const hint = readSignedInHint();
  const userId = signedInUserId({ me, hint });
  const reader = readerStateOf({ userId, deviceUserId: readDeviceAccount()?.userId ?? null });
  return { userId, reader, ribbon: resolvePausedRibbon({ hint, isOnline: true }).kind };
}

const SIGNED_IN = { userId: ME, reader: 'signed-in', ribbon: 'none' };
const SIGNED_OUT = { userId: null, reader: 'signed-out', ribbon: 'expired' };

beforeEach(async () => {
  installLocalStorage();
  await emptyDatabaseOf(OPEN_DATABASE);
  await store.device.adopt(ME);
  await store.rows.lists.put(list('a'));
  replaceSignedInHint(ME);
  setSyncSession({ userId: ME });
});

describe('a session that has ended', () => {
  it('is known on every screen after /api/me names nobody, and the words stay', async () => {
    await settleReader(NOBODY);
    assert.deepEqual(shown(knows(null)), SIGNED_OUT);
    assert.equal(getSyncSession(), null);
    assert.equal((await store.rows.lists.list()).length, 1);
    assert.equal(await store.device.owner(), ME, 'for the same account');
  });

  it('is known after a refused sync too, before /api/me is asked again', async () => {
    const server = new FakeServer();
    server.intercept = () => json({ error: 'unauthorized' }, 401);
    await assert.rejects(syncOnce({ device: appDevice, fetch: server.fetch }));
    assert.deepEqual(shown(knows(READER)), SIGNED_OUT);
  });

  it('stays known when the network goes, and on the next page', async () => {
    await settleReader(NOBODY);
    assert.deepEqual(shown(NOTHING_KNOWN), SIGNED_OUT);
  });

  it('is over when the reader signs in again', async () => {
    await settleReader(NOBODY);
    await settleReader({ isKnown: true, userId: ME, goneUserId: null });
    assert.deepEqual(shown(knows(READER)), SIGNED_IN);
  });
});

describe('what is not the end of a session', () => {
  it('is a server that does not answer', async () => {
    await settleReader({ isKnown: false, userId: null, goneUserId: null });
    assert.deepEqual(shown(NOTHING_KNOWN), SIGNED_IN);
    assert.deepEqual(getSyncSession(), { userId: ME });
  });

  it('is a sign-out, which has no ribbon that asks the reader back', async () => {
    await pauseSync('signed-out');
    await settleReader(NOBODY);
    assert.deepEqual(shown(knows(null)), { userId: null, reader: 'signed-out', ribbon: 'none' });
    assert.equal(readDeviceAccount()?.pause?.reason, 'signed-out');
  });

  it('is a page with the words of another account, whose pause says more', async () => {
    setSyncPause('other-account');
    await settleReader(NOBODY);
    assert.equal(readSignedInHint()?.pause?.reason, 'other-account');
  });

  it('is an account that was deleted: its words are nobody\'s then', async () => {
    await settleReader({ isKnown: true, userId: null, goneUserId: ME });
    assert.deepEqual(shown(knows(null)), { userId: null, reader: 'guest', ribbon: 'none' });
    assert.equal(await store.device.isLeftOver(), true);
  });
});

describe('a page that stays open', () => {
  const page = new FakePage();
  afterEach(() => page.remove());

  it('asks again when the session ends and when the reader is back, and not after a sign-out', async () => {
    page.install();
    let questions = 0;
    globalThis.fetch = () => {
      questions += 1;
      return Promise.resolve(Response.json({ user: READER, build: 'abc' }));
    };
    meStore.subscribe(() => undefined);
    assert.equal(questions, 1);
    await pauseSync('expired');
    assert.equal(questions, 2);
    replaceSignedInHint(ME);
    assert.equal(questions, 3, 'another tab has signed in');
    await pauseSync('signed-out');
    assert.equal(questions, 3);
  });
});
