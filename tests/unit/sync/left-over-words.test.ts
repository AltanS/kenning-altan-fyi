/**
 * What becomes of the words on a device when their account is gone, and somebody else signs in there.
 *
 * They can be private, and the next reader can be another person. So no account gets them unasked, each one
 * is asked once, and until somebody decides they stay readable for a reader without an account.
 */
import 'fake-indexeddb/auto';
import { beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { readDeviceAccount, readSignedInHint } from '#app/lib/auth/signed-in-hint';
import { putLocalList } from '#app/lib/local-store/tinybase';
import { STORAGE_KEYS } from '#app/lib/shell/contract';
import { accountDatabase, LEFT_OVER_DATABASE, readDatabases } from '#app/lib/store/databases';
import type { DeviceStore } from '#app/lib/store/dexie-store';
import { STORE_NAME } from '#app/lib/store/ports';
import { deleteDataOfAccount, keepDataWithoutAccount } from '#app/lib/sync/client/keep-data-without-account';
import { createLeftOverWords, type LeftOverWords } from '#app/lib/sync/client/left-over-words';
import { syncOnce } from '#app/lib/sync/client/sync-once';
import { getSyncSession, setSyncSession } from '#app/lib/sync/sync-session';
import { answer, entry, list, listItem, NOW, NOW_S } from '../store/fixtures';
import { inOldTab } from '../store/old-build';
import type { FakeServer } from './fake-server';
import { names, newPage, newSharedDevice, openOn, type SharedDevice } from './shared-device';

const ANNA = 4;
const BEN = 9;
const CARL = 12;

let server: FakeServer;
let values: Map<string, string>;
let visit: SharedDevice['visit'];
let signOut: SharedDevice['signOut'];

beforeEach(async () => {
  ({ server, values, visit, signOut } = await newSharedDevice());
});

async function signInAs(userId: number): Promise<DeviceStore> {
  server.cookieUser = userId;
  return visit();
}

/** What the screens use on the page of `device`. */
function wordsOn(device: DeviceStore, loadAgain = (): void => undefined): LeftOverWords {
  return createLeftOverWords({ device, open: readDatabases().open, loadAgain });
}

async function writeInOldTab(name: string): Promise<void> {
  await inOldTab(async ({ store }) => void (await putLocalList({ id: name, name, languagePair: '' }, { store })));
}

/** The names of the databases that this account would be asked about. */
async function askedOf(userId: number, device: DeviceStore): Promise<string[]> {
  const found = await wordsOn(device).find();
  return found.filter(({ isOpen, leftBy }) => !isOpen && !leftBy.includes(userId)).map(({ name }) => name);
}

/** Two lookups, a list and an answer. */
async function writeWords(device: DeviceStore, whose: string): Promise<void> {
  await device.store.rows.history.put(entry(`${whose} one`, NOW));
  await device.store.rows.history.put(entry(`${whose} two`, NOW));
  await device.store.rows.lists.put(list(`list-${whose}`, `Of ${whose}`));
  await device.store.reviews.append(answer(`e-${whose}`));
}

const ofPage = (device: DeviceStore) => ({ device: device.store.device, open: readDatabases().open });

/** The reader deletes the account and leaves everything as the dialog has it. */
async function annaDeletesHerAccount(): Promise<DeviceStore> {
  const page = await signInAs(ANNA);
  await writeWords(page, 'Anna');
  await keepDataWithoutAccount({ userId: ANNA, ...ofPage(page) });
  server.cookieUser = null;
  return page;
}

describe('the words of an account that was deleted', () => {
  it('stay readable without an account, and new ones go to them', async () => {
    const page = await annaDeletesHerAccount();
    assert.deepEqual(await names(page), ['Of Anna']);
    assert.deepEqual([readDeviceAccount(), getSyncSession()], [null, null]);
    const later = await visit();
    await later.store.rows.lists.put(list('b', 'Later'));
    assert.deepEqual(await names(await visit()), ['Later', 'Of Anna']);
  });

  it('do not go to the next account, which starts empty and is asked', async () => {
    await annaDeletesHerAccount();
    const ben = await signInAs(BEN);
    assert.deepEqual(await names(ben), []);
    assert.deepEqual(await ben.store.rows.history.list(), []);
    await syncOnce({ device: ben, fetch: server.fetch });
    assert.deepEqual(server.live(BEN), []);
    assert.deepEqual(readSignedInHint(), { userId: BEN }, 'and nothing holds the sync of the account back');
    assert.deepEqual(await wordsOn(ben).find(), [
      { name: STORE_NAME, isOpen: false, words: 2, lists: 1, notes: 0, courses: 0, answers: 1, isEmpty: false, leftBy: [] },
    ]);
  });

  it('are counted with a note that stands on a word in a list', async () => {
    const page = await annaDeletesHerAccount();
    await page.store.rows.listItems.put(listItem('i1', { lemma: 'istasyon', note: 'where the train stops' }));
    assert.deepEqual((await wordsOn(await signInAs(BEN)).find()).map(({ words, notes }) => [words, notes]), [[3, 1]]);
  });

  it('do not go to it through a sync that was waiting for the sign-in', async () => {
    await annaDeletesHerAccount();
    server.cookieUser = BEN;
    const page = newPage();
    const opening = openOn(page, BEN);
    setSyncSession({ userId: BEN });
    const syncing = syncOnce({ device: page.device, fetch: server.fetch });
    assert.equal(await opening, 'moved');
    await assert.rejects(syncing, { failure: 'other-account' });
    assert.deepEqual(server.live(BEN), []);
    assert.equal(await page.device.store.device.owner(), null);
    assert.deepEqual(await names(await visit()), [], 'and the next page is fine');
  });

  it('do not go to it when the browser forgot which database is whose', async () => {
    await annaDeletesHerAccount();
    values.clear();
    assert.deepEqual(await names(await signInAs(BEN)), []);
    assert.deepEqual(server.live(BEN), []);
  });

  it('hold nothing that names the account', async () => {
    await annaDeletesHerAccount();
    await signInAs(BEN);
    assert.deepEqual(readDatabases(), { open: accountDatabase(BEN), owners: { [STORE_NAME]: null, [accountDatabase(BEN)]: BEN } });
  });

  it('do not count as the words of another account before an Erase', async () => {
    await annaDeletesHerAccount();
    assert.deepEqual(await (await signInAs(BEN)).store.device.otherAccounts(), { count: 0, unsent: 0 });
  });
});

describe('"Add them"', () => {
  it('moves everything into the account and to the server, once', async () => {
    await annaDeletesHerAccount();
    const ben = await signInAs(BEN);
    await ben.store.rows.lists.put(list('b', 'Of Ben'));
    const words = wordsOn(ben);
    await words.add({ names: [STORE_NAME], userId: BEN });
    assert.deepEqual(await names(ben), ['Of Ben', 'Of Anna']);
    assert.equal((await ben.store.cards.get('c:house:de:r'))?.reps, 1, 'practice came along');
    assert.deepEqual(await words.find(), []);
    await syncOnce({ device: ben, fetch: server.fetch });
    assert.deepEqual(server.live(BEN).toSorted(), ['history/Anna one', 'history/Anna two', 'lists/b', 'lists/list-Anna', 'reviews/e-Anna']);
    await words.add({ names: [STORE_NAME], userId: BEN });
    assert.equal(await ben.store.device.unsentCount(), 0, 'a second tab that still shows the question changes nothing');
  });

  it('is only for the account whose words the page shows', async () => {
    await annaDeletesHerAccount();
    const ben = await signInAs(BEN);
    await assert.rejects(wordsOn(ben).add({ names: [STORE_NAME], userId: CARL }), { kind: 'other-owner' });
    assert.deepEqual(await names(ben), []);
    assert.deepEqual(await askedOf(BEN, ben), [STORE_NAME], 'and they are still there');
  });

  it('takes no database that is somebody\'s, whatever the screen says', async () => {
    const anna = await signInAs(ANNA);
    await writeWords(anna, 'Anna');
    await signOut(anna);
    const ben = await signInAs(BEN);
    await wordsOn(ben).add({ names: [STORE_NAME], userId: BEN });
    await wordsOn(ben).remove([STORE_NAME]);
    assert.deepEqual(await names(ben), []);
    await signOut(ben);
    assert.deepEqual(await names(await signInAs(ANNA)), ['Of Anna']);
  });
});

describe('"Leave them"', () => {
  it('is asked once for each account', async () => {
    await annaDeletesHerAccount();
    const ben = await signInAs(BEN);
    let calls = 0;
    const words = wordsOn(ben);
    const stop = words.subscribe(() => void (calls += 1));
    await words.leave({ names: [STORE_NAME], userId: BEN });
    stop();
    assert.equal(calls, 1, 'the question goes away');
    assert.deepEqual(await askedOf(BEN, ben), []);
    assert.deepEqual(await askedOf(BEN, await visit()), [], 'also on the next page');
    await signOut(ben);
    assert.deepEqual(await askedOf(CARL, await signInAs(CARL)), [STORE_NAME], 'they can be the words of the next one');
  });

  it('asks about the words of another account that goes later, and only about those', async () => {
    await annaDeletesHerAccount();
    const ben = await signInAs(BEN);
    await writeWords(ben, 'Ben');
    await keepDataWithoutAccount({ userId: BEN, ...ofPage(ben) });
    const carl = await signInAs(CARL);
    await wordsOn(carl).leave({ names: [STORE_NAME], userId: CARL });
    assert.deepEqual(await askedOf(CARL, carl), [accountDatabase(BEN)]);
  });

  it('leaves them readable for a reader without an account', async () => {
    await annaDeletesHerAccount();
    const ben = await signInAs(BEN);
    await ben.store.rows.lists.put(list('b', 'Of Ben'));
    await wordsOn(ben).leave({ names: [STORE_NAME], userId: BEN });
    await signOut(ben);
    const signedOut = await visit();
    assert.deepEqual(await names(signedOut), ['Of Ben'], 'the device goes on with the words of the last account');

    let loads = 0;
    wordsOn(signedOut, () => void (loads += 1)).show(STORE_NAME);
    assert.equal(loads, 1);
    const shown = await visit();
    assert.deepEqual(await names(shown), ['Of Anna']);
    assert.equal(readDeviceAccount(), null);
    assert.deepEqual((await wordsOn(shown).find()).map(({ isOpen }) => isOpen), [true]);

    assert.deepEqual(await names(await signInAs(BEN)), ['Of Ben'], 'and nobody has lost anything');
    assert.deepEqual(server.live(BEN), ['lists/b']);
  });
});

describe('"Add them"', () => {
  const HAUS = { id: 'f:haus', headwordId: null, senseId: null, lemma: 'Haus', translationSnapshot: 'ev', from: 'de', to: 'tr' } as const;

  async function annaSavesAWordAndGoes(): Promise<void> {
    const anna = await signInAs(ANNA);
    await anna.store.rows.favorites.put(HAUS);
    await keepDataWithoutAccount({ userId: ANNA, ...ofPage(anna) });
    server.cookieUser = null;
  }

  it('brings a word also when the account once took it off', async () => {
    await annaSavesAWordAndGoes();
    const ben = await signInAs(BEN);
    await ben.store.rows.favorites.put(HAUS);
    await ben.store.rows.favorites.remove(HAUS.id);
    await wordsOn(ben).add({ names: [STORE_NAME], userId: BEN });
    assert.equal((await ben.store.rows.favorites.list()).length, 1);
    await syncOnce({ device: ben, fetch: server.fetch });
    assert.deepEqual(server.live(BEN), [`favorites/${HAUS.id}`], 'and it is in the account');
  });

  it('also when the account took it off on another device, and this one hears of it later', async () => {
    await annaSavesAWordAndGoes();
    const ben = await signInAs(BEN);
    server.write(BEN, [{ c: 'favorites', id: HAUS.id, l: NOW_S - 60, d: 'laptop', u: NOW, del: true, p: null }]);
    await wordsOn(ben).add({ names: [STORE_NAME], userId: BEN });
    await syncOnce({ device: ben, fetch: server.fetch });
    assert.equal((await ben.store.rows.favorites.list()).length, 1);
    assert.deepEqual(server.live(BEN), [`favorites/${HAUS.id}`]);
  });

  it('but a word that the account takes off after that stays off', async () => {
    await annaSavesAWordAndGoes();
    const ben = await signInAs(BEN);
    await wordsOn(ben).add({ names: [STORE_NAME], userId: BEN });
    await syncOnce({ device: ben, fetch: server.fetch });
    server.write(BEN, [{ c: 'favorites', id: HAUS.id, l: NOW_S + 60, d: 'laptop', u: NOW, del: true, p: null }]);
    await syncOnce({ device: ben, fetch: server.fetch });
    assert.deepEqual(await ben.store.rows.favorites.list(), []);
  });
});

describe('a tab of the old build that stays open on a shared device', () => {
  it('gives the words of the second reader to nobody, and each of the two is asked', async () => {
    const anna = await signInAs(ANNA);
    await anna.store.rows.lists.put(list('a', 'Of Anna'));
    await signOut(anna);
    const ben = await signInAs(BEN);
    await writeInOldTab('Secret list of Ben');
    const again = await visit();
    assert.deepEqual([await names(again), await askedOf(BEN, again)], [[], [LEFT_OVER_DATABASE]]);
    await signOut(ben);
    const back = await signInAs(ANNA);
    assert.deepEqual([await names(back), server.live(ANNA)], [['Of Anna'], ['lists/a']]);
    assert.deepEqual(await askedOf(ANNA, back), [LEFT_OVER_DATABASE]);
  });

  it('nor what somebody wrote in it while the only account was signed out', async () => {
    await signOut(await signInAs(ANNA));
    await writeInOldTab('Of a guest');
    const back = await signInAs(ANNA);
    assert.deepEqual([await names(back), server.live(ANNA)], [[], []]);
    assert.deepEqual(await askedOf(ANNA, back), [LEFT_OVER_DATABASE]);
    await signOut(back);
    await signInAs(ANNA);
    await writeInOldTab('Later');
    const later = await visit();
    assert.deepEqual(await names(later), [], 'also after the next syncs, nobody can say who is at that tab');
  });
});

describe('deleting what is left over', () => {
  it('leaves the words of the account alone, and an old tab brings nothing back', async () => {
    await inOldTab(async ({ store }) => void (await putLocalList({ id: 'old', name: 'Old list', languagePair: '' }, { store })));
    await annaDeletesHerAccount();
    const ben = await signInAs(BEN);
    await ben.store.rows.lists.put(list('b', 'Of Ben'));
    await wordsOn(ben).remove([STORE_NAME]);
    assert.deepEqual(await wordsOn(ben).find(), []);
    assert.deepEqual(await names(ben), ['Of Ben']);
    await signOut(ben);
    values.delete(STORAGE_KEYS.databases);
    assert.deepEqual(await names(await visit()), [], 'the first database is there and empty');
  });

  it('also when they are the ones on the page', async () => {
    const page = await annaDeletesHerAccount();
    const seen: number[] = [];
    const stop = page.store.live.watch(async () => (await page.store.rows.lists.list()).length, (count) => seen.push(count));
    await wordsOn(page).remove([STORE_NAME]);
    assert.deepEqual(await names(page), []);
    assert.equal(await page.store.device.isLeftOver(), false);
    stop();
    await page.store.rows.lists.put(list('g', 'Of a guest'));
    assert.deepEqual(await names(await signInAs(BEN)), ['Of a guest'], 'what comes after it goes to the first account, unasked');
  });
});

describe('"Also delete my words on this device"', () => {
  it('empties the database of this account and no other', async () => {
    const anna = await signInAs(ANNA);
    await writeWords(anna, 'Anna');
    await signOut(anna);
    const ben = await signInAs(BEN);
    await writeWords(ben, 'Ben');
    await deleteDataOfAccount({ userId: BEN, ...ofPage(ben) });
    server.cookieUser = null;
    const page = await visit();
    assert.deepEqual([await names(page), await page.store.rows.history.list(), await page.store.reviews.since(0)], [[], [], []]);
    assert.deepEqual(await wordsOn(page).find(), []);
    assert.equal(readDeviceAccount(), null);
    assert.equal(values.has(STORAGE_KEYS.erasedAt), false, 'the words of the old build are not of this account');
    assert.deepEqual(await names(await signInAs(ANNA)), ['Of Anna']);
  });

  it('takes the words of the old build with it when they were of this account', async () => {
    await inOldTab(async ({ store }) => void (await putLocalList({ id: 'old', name: 'Old list', languagePair: '' }, { store })));
    const anna = await signInAs(ANNA);
    assert.deepEqual(await names(anna), ['Old list']);
    await deleteDataOfAccount({ userId: ANNA, ...ofPage(anna) });
    server.cookieUser = null;
    assert.deepEqual(await names(await visit()), []);
  });

  it('leaves what an old tab wrote after the last start, and the next account is asked about it', async () => {
    const anna = await signInAs(ANNA);
    await writeInOldTab('Never copied');
    await deleteDataOfAccount({ userId: ANNA, ...ofPage(anna) });
    server.cookieUser = null;
    await writeInOldTab('Written later');
    assert.ok((await names(await visit())).includes('Written later'), 'a reader without an account sees it');
    const ben = await signInAs(BEN);
    assert.deepEqual(await names(ben), []);
    await wordsOn(ben).add({ names: await askedOf(BEN, ben), userId: BEN });
    assert.deepEqual((await names(ben)).toSorted(), ['Never copied', 'Written later']);
  });
});

describe('an account that was deleted on another device', () => {
  it('lets go of its words also when their database is closed', async () => {
    const anna = await signInAs(ANNA);
    await writeWords(anna, 'Anna');
    await signOut(anna);
    const ben = await signInAs(BEN);
    await keepDataWithoutAccount({ userId: ANNA, ...ofPage(ben) });
    assert.deepEqual(readDeviceAccount(), { userId: BEN }, 'the reader of this page stays signed in');
    assert.deepEqual(await askedOf(BEN, ben), [STORE_NAME]);
  });

  it('changes nothing when this device holds nothing of it, and may be heard twice', async () => {
    await annaDeletesHerAccount();
    const ben = await signInAs(BEN);
    await writeWords(ben, 'Ben');
    await wordsOn(ben).leave({ names: [STORE_NAME], userId: BEN });
    for (const userId of [ANNA, CARL]) await keepDataWithoutAccount({ userId, ...ofPage(ben) });
    assert.deepEqual(await askedOf(BEN, ben), []);
    assert.deepEqual(await names(ben), ['Of Ben']);
    assert.equal(await ben.store.device.owner(), BEN);
  });

  it('gets its words back when the server had only lost it for a while', async () => {
    await (await visit()).store.rows.lists.put(list('g', 'Of a guest'));
    await signOut(await signInAs(ANNA));
    const ben = await signInAs(BEN);
    await writeWords(ben, 'Ben');
    await keepDataWithoutAccount({ userId: BEN, ...ofPage(ben) });
    assert.deepEqual(await names(await signInAs(BEN)), ['Of Ben']);
  });
});

describe('what a guest writes', () => {
  it('goes unasked to the first account, but not to one that has words of its own here', async () => {
    const ben = await signInAs(BEN);
    await ben.store.rows.lists.put(list('b', 'Of Ben'));
    await signOut(ben);
    // Somebody without an account on an empty database, as after "Also delete my words on this device".
    values.set(STORAGE_KEYS.databases, JSON.stringify({ open: accountDatabase(CARL), owners: { [STORE_NAME]: BEN } }));
    values.delete('kenning-signed-in-hint');
    await writeWords(await visit(), 'a guest');
    const again = await signInAs(BEN);
    assert.deepEqual(await names(again), ['Of Ben']);
    assert.deepEqual(await askedOf(BEN, again), [accountDatabase(CARL)]);
  });
});
