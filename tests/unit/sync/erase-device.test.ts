/** Erase is the only thing that deletes the reader's data, and it either deletes all of it or nothing. */
import 'fake-indexeddb/auto';
import { beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

import { readDeviceAccount, readSignedInHint, replaceSignedInHint } from '#app/lib/auth/signed-in-hint';
import { putLocalList } from '#app/lib/local-store/tinybase';
import { STORAGE_KEYS } from '#app/lib/shell/contract';
import { appStore } from '#app/lib/store/app-store';
import { createDeviceStore } from '#app/lib/store/dexie-store';
import { OLD_DATABASE } from '#app/lib/store/legacy-file';
import { StoreError } from '#app/lib/store/store-error';
import { eraseDevice } from '#app/lib/sync/client/erase-device';
import { keepDataWithoutAccount } from '#app/lib/sync/client/keep-data-without-account';
import { eraseOtherAccountData } from '#app/lib/sync/erase-other-account';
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

const broken = () => Promise.reject(new Error('the disk is broken'));
const blocked = () => Promise.reject(new StoreError({ kind: 'erase-blocked', message: 'Another tab is open.' }));

// First, and in this order: the store of the page can be erased only once per page load.
describe('Erase of the page', () => {
  it('leaves no database of this app, and nothing that names the reader', async () => {
    values.set('translate.sync.state.4', '{}');
    values.set(STORAGE_KEYS.theme, 'dark');
    await inOldTab(async ({ store }) => {
      await putLocalList({ id: 'old', name: 'Old list', languagePair: '' }, { store });
    });
    for (const name of ['translate-outbox', 'kenning-device-dictionary', 'kenning-something-new']) {
      (await opened(indexedDB.open(name))).close();
    }
    (await opened(indexedDB.open('of-another-app'))).close();
    await appStore.rows.lists.put(list('a'));
    assert.equal((await appStore.rows.lists.list()).length, 2, 'the old list came over');

    await appStore.device.erase();

    assert.deepEqual(await databases(), ['of-another-app']);
    assert.deepEqual([...values.keys()].toSorted(), [STORAGE_KEYS.erasedAt, STORAGE_KEYS.theme].toSorted());
    assert.equal(getSyncSession(), null);
    assert.equal(server.cookieUser, null, 'and nobody is signed in');
  });

  it('holds back the rows that an old tab writes afterwards', async () => {
    const erasedAt = Date.now();
    values.set(STORAGE_KEYS.erasedAt, String(erasedAt));
    await inOldTab(async ({ store }) => {
      await putLocalList({ id: 'old', name: 'Zombie', languagePair: '' }, { store, now: () => erasedAt - 1 });
    });
    const { store } = createDeviceStore({
      fold: countingFold,
      name: 'after-erase',
      oldBuild: { account: () => readDeviceAccount() && null, erasedAt: () => Number(values.get(STORAGE_KEYS.erasedAt)) },
    });
    assert.deepEqual(await store.rows.lists.list(), []);
    assert.ok((await databases()).includes(OLD_DATABASE));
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

describe('Erase of the data of another account', () => {
  it('hands the device to the account that is signed in', async () => {
    const outcome = await eraseOtherAccountData({ oldUserId: ME, newUserId: 9, wipe: async () => undefined });
    assert.equal(outcome, 'erased');
    assert.deepEqual(readSignedInHint(), { userId: 9 });
    assert.equal(getSyncSession(), null);
    assert.deepEqual(server.seen, [], 'and signs nobody out');
  });

  it("answers 'blocked' and changes nothing when another tab holds the data", async () => {
    const before = new Map(values);
    assert.equal(await eraseOtherAccountData({ oldUserId: ME, newUserId: 9, wipe: blocked }), 'blocked');
    assert.deepEqual(values, before);
  });

  it('does not swallow another error', async () => {
    await assert.rejects(eraseOtherAccountData({ oldUserId: ME, newUserId: 9, wipe: broken }), /disk/);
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
