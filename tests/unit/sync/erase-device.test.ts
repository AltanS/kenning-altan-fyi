/** Erase is the only thing that deletes the reader's data, and it either deletes all of it or nothing. */
import 'fake-indexeddb/auto';
import { beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

import { readDeviceAccount, replaceSignedInHint } from '#app/lib/auth/signed-in-hint';
import { putLocalList } from '#app/lib/local-store/tinybase';
import { STORAGE_KEYS } from '#app/lib/shell/contract';
import { appStore } from '#app/lib/store/app-store';
import { noteOwner, readDatabases } from '#app/lib/store/databases';
import { createDeviceStore } from '#app/lib/store/dexie-store';
import { StoreError } from '#app/lib/store/store-error';
import { eraseDevice } from '#app/lib/sync/client/erase-device';
import { keepDataWithoutAccount } from '#app/lib/sync/client/keep-data-without-account';
import { getSyncSession, setSyncSession } from '#app/lib/sync/sync-session';
import { answer, countingFold, list } from '../store/fixtures';
import { inOldTab, opened } from '../store/old-build';
import { installLocalStorage } from './browser';
import { FakeServer } from './fake-server';
import { newDevice } from './phone';

const ME = 4;
let values: Map<string, string>;
let server: FakeServer;
beforeEach(() => {
  values = installLocalStorage();
  server = new FakeServer();
  globalThis.fetch = server.fetch;
  replaceSignedInHint(ME);
  setSyncSession({ userId: ME });
});

async function databases(): Promise<(string | undefined)[]> {
  return (await indexedDB.databases()).map((database) => database.name);
}

const blocked = () => Promise.reject(new StoreError({ kind: 'erase-blocked', message: 'Another tab is open.' }));

// First, and in this order: the store of the page can be erased only once per page load.
describe('Erase of the page', () => {
  it('leaves no database of this app, and nothing that names the reader', async () => {
    values.set('translate.sync.state.4', '{}');
    values.set(STORAGE_KEYS.theme, 'dark');
    await inOldTab(async ({ store }) => {
      await putLocalList({ id: 'old', name: 'Old list', languagePair: '' }, { store });
    });
    const other = createDeviceStore({ fold: countingFold, name: 'kenning-account-9' });
    await other.store.rows.lists.put(list('b'));
    noteOwner({ name: 'kenning-account-9', userId: 9 });
    for (const name of ['translate-outbox', 'kenning-device-dictionary', 'kenning-something-new']) {
      (await opened(indexedDB.open(name))).close();
    }
    (await opened(indexedDB.open('of-another-app'))).close();
    await appStore.rows.lists.put(list('a'));
    assert.equal((await appStore.rows.lists.list()).length, 2, 'the old list came over');
    assert.deepEqual(await appStore.device.otherAccounts(), { count: 1, unsent: 1 }, 'and the text of Erase can name the other account');

    await appStore.device.erase();

    assert.deepEqual(await databases(), ['of-another-app']);
    assert.deepEqual([...values.keys()].toSorted(), [STORAGE_KEYS.erasedAt, STORAGE_KEYS.theme].toSorted());
    assert.equal(getSyncSession(), null);
    assert.equal(server.cookieUser, null, 'and nobody is signed in');
  });

  it('is also over for an account whose database only the register knows', async () => {
    noteOwner({ name: 'kenning-account-9', userId: 9 });
    await eraseDevice({ wipe: async () => undefined });
    assert.deepEqual(readDatabases(), { open: 'kenning', owners: {} });
  });
});

describe('an Erase that another tab blocks', () => {
  it('changes nothing', async () => {
    values.set('translate.sync.state.4', '{}');
    const before = new Map(values);
    await assert.rejects(eraseDevice({ wipe: blocked }), { kind: 'erase-blocked' });
    assert.deepEqual(values, before);
    values.set(STORAGE_KEYS.erasedAt, '123');
    await assert.rejects(eraseDevice({ wipe: blocked }));
    assert.equal(values.get(STORAGE_KEYS.erasedAt), '123', 'the time of an earlier Erase still counts');
    assert.equal(server.cookieUser, ME, 'and the reader stays signed in');
  });
});

describe('after the account was deleted', () => {
  it('the rows stay, belong to nobody, and go to the next account', async () => {
    const { store } = newDevice();
    await store.device.adopt(ME);
    await store.rows.lists.put(list('a'));
    await store.reviews.append(answer('e1'));
    await keepDataWithoutAccount(store.device);
    assert.equal(await store.device.owner(), null);
    assert.equal(readDeviceAccount(), null);
    assert.equal(getSyncSession(), null);
    assert.equal((await store.rows.lists.list()).length, 1);
    await store.device.adopt(9);
    assert.equal(await store.device.unsentCount(), 2);
  });
});

describe('the only caller', () => {
  /** A definition or a mention in a comment is not a call. */
  const CALL = /(?<!function )wipeDeviceStore\(\)/;

  it('of the function that deletes the databases is Erase', () => {
    const root = new URL('../../../app/', import.meta.url);
    const files = readdirSync(root, { recursive: true, encoding: 'utf8' }).filter((path) => /\.tsx?$/.test(path));
    const callers = files.filter((path) => CALL.test(readFileSync(new URL(path, root), 'utf8')));
    assert.deepEqual(callers, ['lib/sync/client/erase-device.ts']);
  });
});
