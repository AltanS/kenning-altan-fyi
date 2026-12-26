/** One sync for the account that is signed in on this page, with everything that has to be right before it. */
import { pauseForOwner, readSignedInHint } from '#app/lib/auth/signed-in-hint';
import { appDevice } from '#app/lib/store/app-device';
import type { DeviceStore } from '#app/lib/store/dexie-store';
import { pauseSync } from '#app/lib/sync/session-pause';
import { getSyncSession, syncSessionSignal } from '#app/lib/sync/sync-session';
import { runCycle, type PushScope } from './cycle';
import { createSyncHttp } from './http';
import { withSyncLock } from './lock';
import { payOwedSignOut } from './owed-sign-out';
import { setSyncStatus } from './status';
import { isSyncFailed, SyncFailed } from './sync-failed';

export interface SyncOnceOptions {
  scope?: PushScope;
  device?: DeviceStore;
  fetch?: typeof globalThis.fetch;
}

/**
 * False when there was nothing to do: nobody is signed in here, sync is paused, or an Erase had to sign out first.
 * Throws `SyncFailed`. A refusal of the account has paused sync by then.
 */
export async function syncOnce({ scope = 'all', device = appDevice, fetch }: SyncOnceOptions = {}): Promise<boolean> {
  if (activeUserId() === null) return false;
  return withSyncLock(async () => {
    // Waiting for the lock can take a while, and the reader may have signed out in the meantime.
    const userId = activeUserId();
    if (userId === null) return false;
    setSyncStatus({ isRunning: true });
    try {
      if (await payOwedSignOut({ kv: device.store.kv, fetch })) {
        setSyncStatus({ isRunning: false, failure: null });
        return false;
      }
      await syncFor({ scope, device, fetch, userId });
      // With less than everything going out, the account is still full as far as this page knows.
      setSyncStatus({ isRunning: false, failure: scope === 'all' ? null : 'account-full', lastSyncedAt: Date.now() });
      return true;
    } catch (cause) {
      setSyncStatus({ isRunning: false, failure: isSyncFailed(cause) ? cause.failure : 'client-bug' });
      if (isSyncFailed(cause) && (cause.failure === 'expired' || cause.failure === 'other-account')) await pauseSync(cause.failure);
      throw cause;
    }
  });
}

function activeUserId(): number | null {
  if (readSignedInHint()?.pause !== undefined) return null;
  return getSyncSession()?.userId ?? null;
}

interface SyncFor {
  userId: number;
  scope: PushScope;
  device: DeviceStore;
  fetch: SyncOnceOptions['fetch'];
}

async function syncFor({ userId, scope, device, fetch }: SyncFor): Promise<void> {
  const { store } = device;
  const owner = await store.device.owner();
  if (owner !== null && owner !== userId) {
    // The hint said otherwise, or this would not have started. The store is right about its own rows.
    pauseForOwner(owner);
    throw new SyncFailed({ failure: 'other-account', message: 'The rows on this device belong to another account.' });
  }
  await store.device.adopt(userId);
  const pause = (await store.kv.get('syncPause')) ?? null;
  if (pause !== null) await store.kv.set('syncPause', null);
  const http = createSyncHttp({ userId, signal: syncSessionSignal(), fetch });
  await runCycle({ userId, replica: device.replicaOf(userId), kv: store.kv, http, scope });
}
