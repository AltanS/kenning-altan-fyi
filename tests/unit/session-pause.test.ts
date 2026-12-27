/**
 * What a pause writes, on the hint that the shell reads and in the store.
 *
 * That a real 401 and a real 412 of the server lead here is in tests/unit/sync/sync-once.test.ts.
 */
import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { readSignedInHint, replaceSignedInHint } from '#app/lib/auth/signed-in-hint';
import type { Kv, KvValues } from '#app/lib/store/ports';
import { pauseSync } from '#app/lib/sync/session-pause';
import { clearSyncSession, getSyncSession, setSyncSession } from '#app/lib/sync/sync-session';
import { installLocalStorage } from './sync/browser';

const ME = 7;
let kept: Partial<KvValues>;
const kv: Kv = {
  get: async (key) => kept[key],
  set: async (key, value) => void (kept[key] = value),
};

beforeEach(() => {
  installLocalStorage();
  kept = {};
  replaceSignedInHint(ME);
  setSyncSession({ userId: ME });
});

afterEach(() => clearSyncSession());

describe('a pause', () => {
  it('ends the session, keeps whose data this is, and says why', async () => {
    for (const reason of ['expired', 'other-account'] as const) {
      replaceSignedInHint(ME);
      setSyncSession({ userId: ME });
      await pauseSync(reason, kv);
      assert.equal(getSyncSession(), null);
      assert.equal(readSignedInHint()?.userId, ME);
      assert.equal(readSignedInHint()?.pause?.reason, reason);
      assert.equal(kept.syncPause?.reason, reason);
      assert.equal(kept.wasLeft, undefined, 'nobody left');
    }
  });

  it('for another account is not made weaker by a session that ends', async () => {
    await pauseSync('other-account', kv);
    await pauseSync('expired', kv);
    assert.equal(readSignedInHint()?.pause?.reason, 'other-account');
  });

  it('for another account says more than an ended session, and takes its place', async () => {
    await pauseSync('expired', kv);
    await pauseSync('other-account', kv);
    assert.equal(readSignedInHint()?.pause?.reason, 'other-account');
  });

  it('does not make up an account where the device names none', async () => {
    installLocalStorage();
    await pauseSync('expired', kv);
    assert.equal(getSyncSession(), null);
    assert.equal(readSignedInHint(), null);
    assert.equal(globalThis.localStorage.length ?? 0, 0);
  });
});
