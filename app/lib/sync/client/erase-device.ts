/**
 * Erase: the only thing in this app that deletes the data of a reader.
 *
 * It also signs out. Else the copy in the account would be back at the next load, and Erase would look broken.
 * The exception is the Erase in the ribbon: there the reader who is signed in takes the device over.
 *
 * The time goes in first. A tab of the old build can write its rows back into the old database at any
 * moment, and the migration ignores rows that are older than this time.
 * When another tab holds a database, nothing is deleted, and the time goes back to what it was.
 */
import { clearSignedInHint, readDeviceAccount, replaceSignedInHint } from '#app/lib/auth/signed-in-hint';
import { reportError } from '#app/lib/report-error';
import { STORAGE_KEYS } from '#app/lib/shell/contract';
import { appDevice, wipeDeviceStore } from '#app/lib/store/app-device';
import { clearSyncSession } from '#app/lib/sync/sync-session';
import { withSyncLock } from './lock';
import { owesSignOut, signOutAfterErase } from './owed-sign-out';

/** What the old sync client kept in localStorage, per account. */
const OLD_SYNC_KEYS = 'translate.sync.';

export interface EraseOptions {
  /** The account that takes the device over and stays signed in. Without it, the device belongs to nobody afterwards. */
  nextUserId?: number;
  wipe?: () => Promise<void>;
  fetch?: typeof globalThis.fetch;
}

/** Throws a `StoreError` of kind 'erase-blocked' when another tab has to be closed first. The page must load again after it. */
export async function eraseDevice({ nextUserId, wipe = () => wipeDeviceStore(), fetch }: EraseOptions = {}): Promise<void> {
  const isSignedIn = await mayHaveCookie();
  // Ends a cycle that is on its way, so that Erase does not wait for the network.
  clearSyncSession();
  await withSyncLock(async () => {
    const before = localStorage.getItem(STORAGE_KEYS.erasedAt);
    const erasedAt = Date.now();
    localStorage.setItem(STORAGE_KEYS.erasedAt, String(erasedAt));
    try {
      await wipe();
    } catch (cause) {
      restoreItem(STORAGE_KEYS.erasedAt, before);
      throw cause;
    }
    const keys = Array.from({ length: localStorage.length }, (_none, index) => localStorage.key(index) ?? '');
    for (const key of keys.filter((name) => name.startsWith(OLD_SYNC_KEYS))) localStorage.removeItem(key);
    if (nextUserId !== undefined) {
      replaceSignedInHint(nextUserId);
      return;
    }
    clearSignedInHint();
    if (isSignedIn) await signOutAfterErase({ erasedAt, fetch });
  });
}

/** Also after a sign-out: one without a network leaves the cookie where it is. */
async function mayHaveCookie(): Promise<boolean> {
  if (readDeviceAccount() !== null) return true;
  try {
    return await owesSignOut(appDevice.store.kv);
  } catch (cause) {
    // A store that cannot be read must not keep Erase from deleting it.
    reportError(cause, { operation: 'erase-device', step: 'read-pause' });
    return true;
  }
}

function restoreItem(key: string, value: string | null): void {
  if (value === null) localStorage.removeItem(key);
  if (value !== null) localStorage.setItem(key, value);
}
