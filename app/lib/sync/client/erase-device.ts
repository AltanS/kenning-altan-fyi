/**
 * Erase: the only thing in this app that deletes the data of a reader.
 *
 * The time goes in first. A tab of the old build can write its rows back into the old database at any
 * moment, and the migration ignores rows that are older than this time.
 * When another tab holds a database, nothing is deleted, and the time goes back to what it was.
 */
import { clearSignedInHint, replaceSignedInHint } from '#app/lib/auth/signed-in-hint';
import { STORAGE_KEYS } from '#app/lib/shell/contract';
import { wipeDeviceStore } from '#app/lib/store/app-device';
import { clearSyncSession } from '#app/lib/sync/sync-session';
import { withSyncLock } from './lock';

/** What the old sync client kept in localStorage, per account. */
const OLD_SYNC_KEYS = 'translate.sync.';

export interface EraseOptions {
  /** The account that takes the device over. Without it, the device belongs to nobody afterwards. */
  nextUserId?: number;
  wipe?: () => Promise<void>;
}

/** Throws a `StoreError` of kind 'erase-blocked' when another tab has to be closed first. The page must load again after it. */
export async function eraseDevice({ nextUserId, wipe = () => wipeDeviceStore() }: EraseOptions = {}): Promise<void> {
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
    if (nextUserId === undefined) clearSignedInHint();
    if (nextUserId !== undefined) replaceSignedInHint(nextUserId);
  });
}

function restoreItem(key: string, value: string | null): void {
  if (value === null) localStorage.removeItem(key);
  if (value !== null) localStorage.setItem(key, value);
}
