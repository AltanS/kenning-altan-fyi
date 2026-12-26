/**
 * The one store of the page. Everything that has to be known about the rest of the app is named here:
 * the scheduler that folds the cards, the old build, and what else Erase has to delete.
 *
 * Import app-store.ts, not this file. Its `device.erase` does the whole Erase.
 */
import { readDeviceAccount } from '#app/lib/auth/signed-in-hint';
import { STORAGE_KEYS } from '#app/lib/shell/contract';
import { foldCard } from '#app/lib/tutor/schedule/fold';
import { KenningDb } from './db';
import { createDeviceStore, type DeviceStore } from './dexie-store';
import type { OldBuild } from './migrate-legacy';
import { STORE_NAME, type KvValues } from './ports';

const oldBuild: OldBuild = {
  account: () => {
    const account = readDeviceAccount();
    if (account === null) return null;
    return { userId: account.userId, pause: account.pause ?? null };
  },
  erasedAt: () => Number(globalThis.localStorage?.getItem(STORAGE_KEYS.erasedAt) ?? 0),
};

/**
 * All databases of this app start with its name. The language packs are not among them: they lie in the
 * file system of the browser and in its cache, hold nothing personal, and have their own delete button.
 */
async function databasesOfThisApp(): Promise<readonly string[]> {
  // Missing in old browsers. Then only the databases that device.ts names go.
  const databases = (await globalThis.indexedDB?.databases?.()) ?? [];
  return databases.flatMap(({ name }) => (name?.startsWith(STORE_NAME) ? [name] : []));
}

/** This page shows rows that it can no longer read or change. */
let onClosed = (): void => globalThis.location?.reload();

/**
 * Says what happens when this tab loses the database, because another tab erased the device or runs a newer
 * build. The shell shows its notice here. Without one, the page loads again by itself.
 */
export function whenStoreCloses(show: () => void): void {
  onClosed = show;
}

export const appDevice: DeviceStore = createDeviceStore({
  fold: foldCard,
  alsoErase: databasesOfThisApp,
  oldBuild,
  onClosed: () => onClosed(),
});

/** Deletes every database of the reader. Only Erase calls it (app/lib/sync/client/erase-device.ts). */
export function wipeDeviceStore(): Promise<void> {
  return appDevice.store.device.erase();
}

/**
 * Writes a pause into the store that the next page will open. After an Erase the store of this page stays
 * closed for good, so this needs a connection of its own.
 */
export async function pauseNewStore(pause: NonNullable<KvValues['syncPause']>): Promise<void> {
  const db = new KenningDb();
  try {
    await db.kv.put({ key: 'syncPause', value: pause });
  } finally {
    db.close();
  }
}
