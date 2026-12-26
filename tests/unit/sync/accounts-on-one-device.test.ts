/**
 * Two people on one device. Each account has a database of its own, so no word of one can reach the account
 * of the other, and nobody has to erase anything to make room.
 *
 * A "page" here does what the app does at a start: the register names the database, the server names the
 * reader, and the page loads again when the two do not fit.
 */
import 'fake-indexeddb/auto';
import { beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { readDeviceAccount, readSignedInHint } from '#app/lib/auth/signed-in-hint';
import { putLocalNote } from '#app/lib/local-store/tinybase';
import { setErrorReporter } from '#app/lib/report-error';
import { STORAGE_KEYS } from '#app/lib/shell/contract';
import { accountDatabase, readDatabases } from '#app/lib/store/databases';
import { createDeviceStore, type DeviceStore } from '#app/lib/store/dexie-store';
import { STORE_NAME } from '#app/lib/store/ports';
import { openAccount, type OpenAccountOutcome } from '#app/lib/sync/client/open-account';
import { signOutOrOwe } from '#app/lib/sync/client/owed-sign-out';
import { syncOnce } from '#app/lib/sync/client/sync-once';
import { pauseSync } from '#app/lib/sync/session-pause';
import { clearSyncSession, setSyncSession } from '#app/lib/sync/sync-session';
import { confirmedClock, countingFold, list, NOW } from '../store/fixtures';
import { inOldTab, opened } from '../store/old-build';
import { installLocalStorage } from './browser';
import { FakeServer } from './fake-server';

const ANNA = 4;
const BEN = 9;

let server: FakeServer;
let values: Map<string, string>;
const reported: unknown[] = [];
setErrorReporter((cause) => void reported.push(cause));

beforeEach(async () => {
  for (const { name } of await indexedDB.databases()) await opened(indexedDB.deleteDatabase(name ?? ''));
  values = installLocalStorage();
  server = new FakeServer();
  server.cookieUser = null;
  reported.length = 0;
  clearSyncSession();
});

interface Page {
  device: DeviceStore;
  name: string;
}

/** A new page on the database that the register names. */
function newPage(): Page {
  const name = readDatabases().open;
  const oldBuild = {
    account: () => {
      const account = readDeviceAccount();
      return account === null ? null : { userId: account.userId, pause: account.pause ?? null };
    },
    wasErased: () => false,
  };
  const device = createDeviceStore({ fold: countingFold, clock: confirmedClock(), name, oldBuild: name === STORE_NAME ? oldBuild : undefined });
  return { device, name };
}

function openOn({ device, name }: Page, userId: number): Promise<OpenAccountOutcome> {
  return openAccount({ userId, device: device.store.device, open: name, loadAgain: () => undefined });
}

/** The reader opens the app. The server names whoever its cookie names. */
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

async function signOut(device: DeviceStore): Promise<void> {
  await pauseSync('signed-out', device.store.kv);
  await signOutOrOwe(server.fetch);
}

async function names(device: DeviceStore): Promise<string[]> {
  return (await device.store.rows.lists.list()).map((row) => row.name);
}

/** Anna has used this device, and has signed out with one change that never went out. */
async function annaWasHere(): Promise<void> {
  server.cookieUser = ANNA;
  const page = await visit();
  await page.store.rows.lists.put(list('a', 'Of Anna'));
  await signOut(page);
  assert.equal(server.cookieUser, null);
}

describe('the first account', () => {
  it('takes over what a guest wrote', async () => {
    await (await visit()).store.rows.lists.put(list('g', 'Of a guest'));
    server.cookieUser = ANNA;
    const page = await visit();
    assert.equal(readDatabases().open, STORE_NAME);
    assert.deepEqual(await names(page), ['Of a guest']);
    assert.deepEqual(server.live(ANNA), ['lists/g']);
  });

  it('keeps the device after a sign-out: its words are shown, and new ones are added to them', async () => {
    await annaWasHere();
    const page = await visit();
    assert.deepEqual(await names(page), ['Of Anna']);
    await page.store.rows.lists.put(list('b', 'Later'));
    server.cookieUser = ANNA;
    await visit();
    assert.deepEqual(server.live(ANNA), ['lists/a', 'lists/b']);
  });
});

describe('a second account', () => {
  it('starts with its own words, and neither sees nor sends those of the first', async () => {
    await annaWasHere();
    server.write(BEN, [{ c: 'lists', id: 'b', l: 1, d: 'laptop', u: NOW, del: false, p: { name: 'Of Ben', languagePair: '' } }]);
    server.cookieUser = BEN;
    const page = await visit();
    assert.deepEqual(await names(page), ['Of Ben']);
    assert.deepEqual(server.live(BEN), ['lists/b']);
    assert.deepEqual(server.live(ANNA), []);
    assert.deepEqual(readSignedInHint(), { userId: BEN }, 'and nothing holds its sync back');
    assert.deepEqual(await page.store.device.otherAccounts(), { count: 1, unsent: 1 });
  });

  it('leaves everything as it was for the first one, and finds its own again later', async () => {
    await annaWasHere();
    server.cookieUser = BEN;
    const benjamin = await visit();
    await benjamin.store.rows.lists.put(list('b', 'Of Ben'));
    await signOut(benjamin);

    server.cookieUser = ANNA;
    const anna = await visit();
    assert.deepEqual(await names(anna), ['Of Anna']);
    assert.deepEqual(server.live(ANNA), ['lists/a'], 'the change that waited has gone out');
    await signOut(anna);

    server.cookieUser = BEN;
    assert.deepEqual(await names(await visit()), ['Of Ben']);
    assert.deepEqual(server.live(BEN), ['lists/b']);
  });

  it('does not get the words of a first one whose first sync never came', async () => {
    const page = newPage();
    await page.device.store.rows.lists.put(list('a', 'Of Anna'));
    // The hint names her, the database does not yet.
    values.set('kenning-signed-in-hint', JSON.stringify({ userId: ANNA }));
    server.cookieUser = BEN;
    assert.deepEqual(await names(await visit()), []);
    assert.deepEqual(server.live(BEN), []);
    server.cookieUser = ANNA;
    assert.deepEqual(await names(await visit()), ['Of Anna']);
  });

  it('gets nothing from a tab of the old build that is still open', async () => {
    await annaWasHere();
    server.cookieUser = BEN;
    await visit();
    await inOldTab(async ({ store }) => {
      await putLocalNote({ id: 'n1', headwordId: 'hw', text: 'A private note of Anna' }, { store, now: () => NOW + 60_000 });
    });
    const page = await visit();
    assert.deepEqual(await page.store.rows.notes.list(), []);
    assert.deepEqual(server.live(BEN), []);
  });
});

describe('a register that got lost', () => {
  it('loses no database: each one still knows its owner', async () => {
    await annaWasHere();
    server.cookieUser = BEN;
    await (await visit()).store.rows.lists.put(list('b', 'Of Ben'));
    for (const text of [null, 'nonsense', '{"open":"translate-local","owners":{}}']) {
      values.delete(STORAGE_KEYS.databases);
      if (text !== null) values.set(STORAGE_KEYS.databases, text);
      assert.deepEqual(await names(await visit()), ['Of Ben']);
      assert.equal(readDatabases().open, accountDatabase(BEN));
    }
    values.clear();
    server.cookieUser = ANNA;
    assert.deepEqual(await names(await visit()), ['Of Anna']);
    assert.deepEqual([server.live(ANNA), server.live(BEN)], [['lists/a'], ['lists/b']]);
  });
});

describe('a browser that keeps no register', () => {
  it('leaves the page as it is, syncs nothing, and does not load again and again', async () => {
    await annaWasHere();
    const setItem = localStorage.setItem.bind(localStorage);
    localStorage.setItem = (key, value) => {
      if (key === STORAGE_KEYS.databases) throw new DOMException('full', 'QuotaExceededError');
      setItem(key, value);
    };
    let loads = 0;
    const { device, name } = newPage();
    const outcome = await openAccount({ userId: BEN, device: device.store.device, open: name, loadAgain: () => void (loads += 1) });
    assert.deepEqual([outcome, loads], ['stuck', 0]);
    assert.equal(reported.length, 1);
    setSyncSession({ userId: BEN });
    assert.equal(await syncOnce({ device, fetch: server.fetch }), false);
    assert.deepEqual([server.live(ANNA), server.live(BEN)], [[], []]);
  });
});
