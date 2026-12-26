/**
 * The one store of the page. Everything that has to be known about the rest of the app is named here:
 * which database is open, the scheduler that folds the cards, the old build, and what else Erase has to delete.
 *
 * Import app-store.ts, not this file. Its `device.erase` does the whole Erase.
 */
import { readDeviceAccount } from '#app/lib/auth/signed-in-hint';
import { STORAGE_KEYS } from '#app/lib/shell/contract';
import { foldCard } from '#app/lib/tutor/schedule/fold';
import { deviceClock } from './clock';
import { readDatabases, watchOpenDatabase } from './databases';
import { createDeviceStore, type DeviceStore } from './dexie-store';
import type { OldBuild } from './migrate-legacy';
import { STORE_NAME } from './ports';

/** The database of this page. Another account means another page (app/lib/sync/client/open-account.ts). */
export const OPEN_DATABASE = readDatabases().open;

const oldBuild: OldBuild = {
  account: () => {
    const account = readDeviceAccount();
    if (account === null) return null;
    return { userId: account.userId, pause: account.pause ?? null };
  },
  wasErased: () => (globalThis.localStorage?.getItem(STORAGE_KEYS.erasedAt) ?? null) !== null,
};

/**
 * All databases of this app start with its name. The language packs are not among them: they lie in the
 * file system of the browser and in its cache, hold nothing personal, and have their own delete button.
 */
async function databasesOfThisApp(): Promise<readonly string[]> {
  // Missing in old browsers. Then only the databases go that the register and device.ts name.
  const databases = (await globalThis.indexedDB?.databases?.()) ?? [];
  const { open, owners } = readDatabases();
  return [STORE_NAME, open, ...Object.keys(owners), ...databases.flatMap(({ name }) => (name?.startsWith(STORE_NAME) ? [name] : []))];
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

// Somebody else has signed in in another tab. What this one shows is none of their business.
watchOpenDatabase({ open: OPEN_DATABASE, onOther: () => globalThis.location.reload() });

export const appDevice: DeviceStore = createDeviceStore({
  fold: foldCard,
  clock: deviceClock,
  name: OPEN_DATABASE,
  alsoErase: databasesOfThisApp,
  // The words of the old build belong to the first account of this browser, and to no other.
  oldBuild: OPEN_DATABASE === STORE_NAME ? oldBuild : undefined,
  onClosed: () => onClosed(),
});

/** Deletes every database of the reader. Only Erase calls it (app/lib/sync/client/erase-device.ts). */
export function wipeDeviceStore(): Promise<void> {
  return appDevice.store.device.erase();
}
