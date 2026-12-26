/**
 * The ways in which sync stops for this device, and none of them deletes anything.
 *
 *   'expired'        the session is over (401, a redirect to the sign-in page, or /api/me that names nobody).
 *                    The same account signs in again and sync goes on.
 *   'other-account'  the cookie names somebody else than the rows here belong to (412).
 *   'signed-out'     the reader signed out. The data stays, for the same account.
 *
 * The session goes first, so that no trigger starts another request while the pause is written. Then the
 * hint, which the shell reads. The store keeps a copy, because a page without a hint must not start either.
 */
import { markSignedOut, readSignedInHint, setSyncPause } from '#app/lib/auth/signed-in-hint';
import { reportError } from '#app/lib/report-error';
import { appDevice } from '#app/lib/store/app-device';
import type { Kv, PauseReason } from '#app/lib/store/ports';
import { isSyncRequestError } from '#app/lib/sync/sync-error';
import { clearSyncSession } from '#app/lib/sync/sync-session';

export async function pauseSync(reason: PauseReason, kv: Kv = appDevice.store.kv): Promise<void> {
  clearSyncSession();
  writeHint(reason);
  try {
    await kv.set('syncPause', { reason, at: Date.now() });
    // The next sync takes the pause away. That somebody else could have been here stays true.
    if (reason === 'signed-out') await kv.set('wasLeft', true);
  } catch (cause) {
    // The hint and the ended session already hold sync back. A store that does not open must not keep
    // somebody signed in.
    reportError(cause, { operation: 'sync', step: 'pause' });
  }
}

/**
 * The server names nobody, and this device still thinks that somebody is signed in: the password was changed
 * elsewhere, or the session ran out. No sync would find out, because none starts without a name. After a
 * sign-out there is no hint, so that one stays what it is.
 */
export async function pauseEndedSession(kv?: Kv): Promise<void> {
  const hint = readSignedInHint();
  if (hint === null || hint.pause !== undefined) return;
  await pauseSync('expired', kv);
}

function writeHint(reason: PauseReason): void {
  if (reason === 'signed-out') {
    markSignedOut();
    return;
  }
  // The data here is not of the account whose session just ended, so "expired" would say too little.
  if (reason === 'expired' && readSignedInHint()?.pause?.reason === 'other-account') return;
  setSyncPause(reason);
}

/**
 * The same for an error of the old sync client.
 *
 * @returns `true` when the failure was about who is asking, and has been handled.
 */
export function pauseSyncOnAuthFailure(cause: unknown): boolean {
  if (!isSyncRequestError(cause)) return false;
  if (cause.kind !== 'unauthorized' && cause.kind !== 'account-mismatch') return false;
  clearSyncSession();
  writeHint(cause.kind === 'unauthorized' ? 'expired' : 'other-account');
  return true;
}
