/**
 * KNOWN BUG 2: sign-out wipes the device after a final sync that never reached the server.
 *
 * `/sign-out` tries one last sync, swallows the failure, and deletes the local databases. A reader who
 * signs out on a train loses every edit since the last good sync.
 *
 * BOTH CASES FAIL ON PURPOSE. This folder is outside the `tests/unit` glob, so the gate stays green.
 * Run them with:
 *   node --import tsx --experimental-test-module-mocks --test "tests/known-bugs/*.test.ts"
 * When sign-out stops wiping, this file moves to `tests/unit/store/` and becomes "sign-out keeps every
 * row, for every kind of failure".
 */
import { beforeEach, describe, it, mock } from 'node:test';
import assert from 'node:assert/strict';

import { SyncRequestError } from '#app/lib/sync/sync-error';

/** What the sign-out did, in order. */
let events: string[] = [];
/** How the final sync fails. Each case sets its own. */
let failure = new SyncRequestError({ kind: 'transport', message: 'unset' });

mock.module('#app/lib/local-store', {
  namedExports: {
    wipeDeviceStore: () => {
      events.push('wipe');
      return Promise.resolve([]);
    },
  },
});
mock.module('#app/components/account/sync-client', {
  namedExports: {
    syncNow: () => {
      events.push('final-sync');
      return Promise.reject(failure);
    },
  },
});
mock.module('#app/services/session.server', {
  namedExports: { destroyUserSession: () => Promise.resolve('cookie=') },
});
mock.module('#app/lib/report-error', { namedExports: { reportError: () => {} } });

const { clientAction } = await import('#app/routes/sign-out');
const { SIGNED_IN_HINT_KEY } = await import('#app/lib/auth/signed-in-hint');
const { setSyncSession } = await import('#app/lib/sync/sync-session');

async function signOut(): Promise<void> {
  // SAFETY: `clientAction` reads only `serverAction` from its args.
  await clientAction({
    serverAction: () => {
      events.push('server-action');
      return Promise.resolve(new Response(null, { status: 302 }));
    },
  } as never);
}

beforeEach(() => {
  events = [];
  const stored = new Map<string, string>([[SIGNED_IN_HINT_KEY, JSON.stringify({ userId: 3 })]]);
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key: string) => stored.get(key) ?? null,
      setItem: (key: string, value: string) => void stored.set(key, value),
      removeItem: (key: string) => void stored.delete(key),
    },
  });
  setSyncSession({ userId: 3 });
});

describe('sign-out when the final sync did not reach the server', () => {
  it('keeps the device data when the network is gone', async () => {
    failure = new SyncRequestError({ kind: 'transport', message: 'offline' });
    await signOut();
    assert.ok(events.includes('server-action'), 'the reader must be signed out all the same');
    assert.equal(events.includes('wipe'), false, events.join(' > '));
  });

  it('keeps the device data when the server answered 500', async () => {
    failure = new SyncRequestError({ kind: 'server', message: 'boom', status: 500 });
    await signOut();
    assert.ok(events.includes('server-action'), 'the reader must be signed out all the same');
    assert.equal(events.includes('wipe'), false, events.join(' > '));
  });
});
