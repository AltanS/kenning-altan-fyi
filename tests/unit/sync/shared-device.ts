/**
 * One browser that several people use, against a server in memory.
 *
 * A "page" here does what the app does at a start: the register names the database, the server names the
 * reader, and the page loads again when the two do not fit.
 */
import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';

import { readDeviceAccount } from '#app/lib/auth/signed-in-hint';
import { STORAGE_KEYS } from '#app/lib/shell/contract';
import { readDatabases } from '#app/lib/store/databases';
import { createDeviceStore, type DeviceStore } from '#app/lib/store/dexie-store';
import { STORE_NAME } from '#app/lib/store/ports';
import { openAccount, type OpenAccountOutcome } from '#app/lib/sync/client/open-account';
import { signOutOrOwe } from '#app/lib/sync/client/owed-sign-out';
import { syncOnce } from '#app/lib/sync/client/sync-once';
import { pauseSync } from '#app/lib/sync/session-pause';
import { clearSyncSession, setSyncSession } from '#app/lib/sync/sync-session';
import { confirmedClock, countingFold } from '../store/fixtures';
import { opened } from '../store/old-build';
import { installLocalStorage } from './browser';
import { FakeServer } from './fake-server';

export interface Page {
  device: DeviceStore;
  name: string;
}

/** A new page on the database that the register names. */
export function newPage(): Page {
  const name = readDatabases().open;
  const oldBuild = {
    account: () => {
      const account = readDeviceAccount();
      return account === null ? null : { userId: account.userId, pause: account.pause ?? null };
    },
    erasedAt: () => {
      const time = localStorage.getItem(STORAGE_KEYS.erasedAt);
      return time === null ? null : Number(time);
    },
    first: STORE_NAME,
  };
  const device = createDeviceStore({ fold: countingFold, clock: confirmedClock(), name, oldBuild });
  return { device, name };
}

export function openOn({ device, name }: Page, userId: number): Promise<OpenAccountOutcome> {
  return openAccount({ userId, device: device.store.device, open: name, loadAgain: () => undefined });
}

export interface SharedDevice {
  server: FakeServer;
  /** What is in localStorage. */
  values: Map<string, string>;
  /** The reader opens the app. The server names whoever its cookie names. */
  visit: () => Promise<DeviceStore>;
  signOut: (device: DeviceStore) => Promise<void>;
}

/** A browser that nobody has used yet. */
export async function newSharedDevice(): Promise<SharedDevice> {
  for (const { name } of await indexedDB.databases()) await opened(indexedDB.deleteDatabase(name ?? ''));
  const values = installLocalStorage();
  const server = new FakeServer();
  server.cookieUser = null;
  clearSyncSession();

  async function visit(): Promise<DeviceStore> {
    clearSyncSession();
    const userId = server.cookieUser;
    let page = newPage();
    if (userId === null) return page.device;
    if ((await openOn(page, userId)) === 'moved') {
      page = newPage();
      assert.equal(await openOn(page, userId), 'here', 'one more load is enough');
    }
    setSyncSession({ userId });
    await syncOnce({ device: page.device, fetch: server.fetch });
    return page.device;
  }

  return {
    server,
    values,
    visit,
    signOut: async (device) => {
      await pauseSync('signed-out', device.store.kv);
      await signOutOrOwe(server.fetch);
    },
  };
}

export async function names(device: DeviceStore): Promise<string[]> {
  return (await device.store.rows.lists.list()).map((row) => row.name);
}
