/**
 * One browser, several people: a reader signs out and takes the words along, and a guest brings words to a
 * new account.
 */
import 'fake-indexeddb/auto';
import { beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { readDeviceAccount } from '#app/lib/auth/signed-in-hint';
import { findLeftOver, hasGuestWords } from '#app/lib/store/account-databases';
import { LEFT_OVER_DATABASE, readDatabases } from '#app/lib/store/databases';
import type { DeviceStore } from '#app/lib/store/dexie-store';
import type { Remains } from '#app/lib/store/left-over';
import { STORE_NAME } from '#app/lib/store/ports';
import { deleteWordsHere } from '#app/lib/sync/client/keep-data-without-account';
import { openAccount } from '#app/lib/sync/client/open-account';
import { entry, learnerItem, list, NOW } from '../store/fixtures';
import type { FakeServer } from './fake-server';
import { names, newPage, newSharedDevice, type SharedDevice } from './shared-device';

const ANNA = 4;
const BEN = 9;
const CARL = 12;

let server: FakeServer;
let visit: SharedDevice['visit'];
let signOut: SharedDevice['signOut'];

beforeEach(async () => {
  ({ server, visit, signOut } = await newSharedDevice());
});

function visitAs(userId: number | null): Promise<DeviceStore> {
  server.cookieUser = userId;
  return visit();
}

async function signOutAndDelete(device: DeviceStore, userId: number): Promise<void> {
  await signOut(device);
  await deleteWordsHere({ userId, mayLose: 0, device: device.store.device, open: readDatabases().open });
}

/** Anna has the first database, and Ben has signed out of his and taken his words along. */
async function benTookHisWords(): Promise<void> {
  const anna = await visitAs(ANNA);
  await anna.store.rows.lists.put(list('a', 'Of Anna'));
  await signOut(anna);
  const ben = await visitAs(BEN);
  await ben.store.rows.lists.put(list('b', 'Of Ben'));
  // His words reach his account first.
  await signOutAndDelete(await visitAs(BEN), BEN);
}

describe('a reader who signs out and deletes the words here', () => {
  it('leaves an empty page that is nobody\'s, and does not show those of the first account', async () => {
    await benTookHisWords();
    assert.deepEqual(await names(await visitAs(null)), []);
    assert.equal(readDeviceAccount(), null);
    assert.equal(readDatabases().open, LEFT_OVER_DATABASE);
  });

  it('takes nothing from the others, and finds everything again after the next sign-in', async () => {
    await benTookHisWords();
    assert.deepEqual(await names(await visitAs(BEN)), ['Of Ben']);
    assert.deepEqual(await names(await visitAs(ANNA)), ['Of Anna']);
  });

  it('does not get what a guest wrote after that, and neither does anybody else unasked', async () => {
    await benTookHisWords();
    await (await visitAs(null)).store.rows.lists.put(list('g', 'Of a guest'));
    assert.deepEqual(await names(await visitAs(CARL)), []);
    assert.deepEqual(await names(await visitAs(BEN)), ['Of Ben']);
    assert.deepEqual(server.live(BEN), ['lists/b']);
    assert.deepEqual((await findLeftOver(readDatabases().open)).map(({ name }) => name), [LEFT_OVER_DATABASE]);
  });

  it('leaves the first database free for the next account when it was theirs', async () => {
    const anna = await visitAs(ANNA);
    await anna.store.rows.lists.put(list('a', 'Of Anna'));
    await signOutAndDelete(await visitAs(ANNA), ANNA);
    assert.equal(readDatabases().open, STORE_NAME);
    assert.deepEqual(await names(await visitAs(BEN)), []);
    assert.deepEqual(server.live(BEN), []);
  });
});

/** What the reader hears about the words of the guest. */
async function signIn(userId: number): Promise<Remains[]> {
  const page = newPage();
  const heard: Remains[] = [];
  await openAccount({ userId, device: page.device.store.device, open: page.name, loadAgain: () => undefined, onTakenOver: (words) => void heard.push(words) });
  return heard;
}

describe('what a guest wrote', () => {
  it('is promised to the account before the sign-in, and counted once after it', async () => {
    const guest = await visitAs(null);
    assert.equal(await hasGuestWords(STORE_NAME), false, 'nothing is there yet');
    await guest.store.rows.history.put(entry('h1', NOW));
    await guest.store.rows.history.put(entry('h2', NOW));
    assert.equal(await hasGuestWords(STORE_NAME), true);
    assert.deepEqual((await signIn(ANNA)).map(({ words }) => words), [2]);
    assert.equal(await hasGuestWords(STORE_NAME), false, 'they are hers now');
    assert.deepEqual(await signIn(ANNA), [], 'and the next page says nothing');
  });

  it('is one word for a lookup and the practice word that came from it, and two when the practice word stands alone', async () => {
    const { store } = await visitAs(null);
    await store.rows.history.put({ ...entry('h1', NOW), query: 'Haus' });
    await store.rows.items.put({ ...learnerItem('i1', 'tr'), lemma: 'ev', entryId: 'h1' });
    await store.rows.items.put({ ...learnerItem('i2', 'tr'), lemma: 'su', entryId: null });
    assert.deepEqual((await signIn(ANNA)).map(({ words }) => words), [2]);
  });

  it('is not spoken of when there is nothing', async () => {
    await visitAs(null);
    assert.deepEqual(await signIn(ANNA), []);
  });

  it('is not promised when the reader is asked instead', async () => {
    await benTookHisWords();
    await (await visitAs(null)).store.rows.lists.put(list('g', 'Of a guest'));
    assert.equal(await hasGuestWords(readDatabases().open), false);
    assert.deepEqual(await signIn(CARL), []);
  });

  it('does not make a database only by looking', async () => {
    assert.equal(await hasGuestWords(STORE_NAME), false);
    assert.deepEqual(await indexedDB.databases(), []);
  });
});
