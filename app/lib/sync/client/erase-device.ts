/**
 * Erase deletes the words of every account that has used this browser, and those that are left over from one.
 * The two smaller deletes are in keep-data-without-account.ts (one account, with it) and left-over-words.ts.
 *
 * It also signs out. Else the copy in the account would be back at the next load, and Erase would look broken.
 *
 * The time goes in first. A tab of the old build can write its rows back into the old database at any
 * moment, and a page that finds this time deletes that database again instead of copying it.
 * When another tab holds a database, nothing is deleted, and the time goes back to what it was.
 */
import { clearSignedInHint, readDeviceAccount } from '#app/lib/auth/signed-in-hint';
import { STORAGE_KEYS } from '#app/lib/shell/contract';
import { wipeDeviceStore } from '#app/lib/store/app-device';
import { forgetDatabases } from '#app/lib/store/databases';
import { clearSyncSession } from '#app/lib/sync/sync-session';
import { forgetAccountGone } from './gone-account';
import { withSyncLock } from './lock';
import { owesSignOut, signOutOrOwe } from './owed-sign-out';

/** What the old sync client kept in localStorage, per account. */
const OLD_SYNC_KEYS = 'translate.sync.';

export interface EraseOptions {
  wipe?: () => Promise<void>;
  fetch?: typeof globalThis.fetch;
}

/** Throws a `StoreError` of kind 'erase-blocked' when another tab has to be closed first. The page must load again after it. */
export async function eraseDevice({ wipe = () => wipeDeviceStore(), fetch }: EraseOptions = {}): Promise<void> {
  // Also after a sign-out of an older build: one without a network left the cookie where it is.
  const mayHaveCookie = readDeviceAccount() !== null || owesSignOut();
  // Ends a cycle that is on its way, so that Erase does not wait for the network.
  clearSyncSession();
  await withSyncLock(async () => {
    const before = localStorage.getItem(STORAGE_KEYS.erasedAt);
    localStorage.setItem(STORAGE_KEYS.erasedAt, String(Date.now()));
    try {
      await wipe();
    } catch (cause) {
      restoreItem(STORAGE_KEYS.erasedAt, before);
      throw cause;
    }
    const keys = Array.from({ length: localStorage.length }, (_none, index) => localStorage.key(index) ?? '');
    for (const key of keys.filter((name) => name.startsWith(OLD_SYNC_KEYS))) localStorage.removeItem(key);
    forgetDatabases();
    forgetAccountGone();
    clearSignedInHint();
    if (mayHaveCookie) await signOutOrOwe(fetch);
  });
}

function restoreItem(key: string, value: string | null): void {
  if (value === null) localStorage.removeItem(key);
  if (value !== null) localStorage.setItem(key, value);
}
