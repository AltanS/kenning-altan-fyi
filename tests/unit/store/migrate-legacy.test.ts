/** The rows of the old build come over, every one of them, at every start, and the old database stays as it is. */
import 'fake-indexeddb/auto';
import { beforeEach, describe, it, type TestContext } from 'node:test';
import assert from 'node:assert/strict';

import {
  clearHistory,
  deleteLocalListItem,
  exportBackup,
  listHistory,
  markNudgeShown,
  migrateEnvelopeForward,
  parseBackupEnvelope,
  putFavorite,
  putLocalList,
  putLocalListItem,
  putLocalNote,
  putLocalReviewState,
  recordSearch,
  serializeBackup,
  setLanguagePair,
} from '#app/lib/local-store/tinybase';
import { accountDatabase, LEFT_OVER_DATABASE } from '#app/lib/store/databases';
import { KenningDb } from '#app/lib/store/db';
import { createDeviceStore, type DeviceStore } from '#app/lib/store/dexie-store';
import { entryId } from '#app/lib/store/entry-id';
import { OLD_DATABASE } from '#app/lib/store/legacy-file';
import type { OldBuild } from '#app/lib/store/migrate-legacy';
import type { Stamp } from '#app/lib/store/ports';
import { DAY_MS } from '#app/lib/tutor/types';
import { action as endedSearchHistory } from '#app/routes/api.search-history';
import { countingFold, NOW, NOW_S } from './fixtures';
import { dumpOldDatabase, forgetOldDatabase, inOldTab, opened } from './old-build';

let devices = 0;
let name = '';
let account: ReturnType<OldBuild['account']> = null;
/** When the reader erased this browser. */
let erasedAt: number | null = null;

beforeEach(async () => {
  devices += 1;
  name = `migrated-${devices}`;
  account = null;
  erasedAt = null;
  await forgetOldDatabase();
  for (const beside of [LEFT_OVER_DATABASE, accountDatabase(9)]) await opened(indexedDB.deleteDatabase(beside));
});

/** The new build starts on this device, once more. */
function start({ now = NOW } = {}): DeviceStore {
  return createDeviceStore({
    fold: countingFold,
    now: () => now,
    name,
    oldBuild: { account: () => account, erasedAt: () => erasedAt },
  });
}

const clock = { now: () => NOW - DAY_MS };
const word = { headwordId: 'hw1', senseId: null, lemma: 'Haus', translationSnapshot: 'ev' };

function stampOf({ id, lamport, deviceId, updatedAt }: { id: string } & Omit<Stamp, 'deleted'>) {
  return { id, lamport, deviceId, updatedAt };
}

/** The old build only counted its edits. The copy counts in seconds, so that it meets the new stamps. */
function datedStampOf(row: Parameters<typeof stampOf>[0]) {
  return { ...stampOf(row), lamport: Math.floor(row.updatedAt / 1000) };
}

/** A bit of everything, as the old screens wrote it. */
async function fillOldBuild(): Promise<void> {
  await inOldTab(async ({ store }) => {
    const options = { store, ...clock };
    await putLocalList({ id: 'l1', name: 'Kurs', languagePair: '' }, options);
    await putLocalList({ id: 'l1', name: 'Kurs B1', languagePair: '' }, options);
    await putLocalListItem({ id: 'i1', listId: 'l1', note: '', ...word }, options);
    await putLocalListItem({ id: 'i2', listId: 'l1', note: '', ...word, lemma: 'Baum' }, options);
    await deleteLocalListItem('i2', options);
    await putLocalNote({ id: 'n1', headwordId: 'hw1', text: 'Merken' }, options);
    await putFavorite({ ...word, from: 'de', to: 'tr' }, options);
    await putLocalReviewState({ id: 'i1', gotItCount: 0, stillLearningCount: 2, lastReviewedAt: NOW - DAY_MS }, options);
    await recordSearch({ query: 'Haus', from: 'de', to: 'tr', headwordId: 'hw1', translation: 'ev' }, options);
    await setLanguagePair({ source: 'detect', target: 'tr' }, { store });
    await markNudgeShown('2026-12-25', { store });
  });
}

describe('the first start of the new build', () => {
  it('brings every row with its id, its device and its time', async () => {
    await fillOldBuild();
    let saved = '';
    await inOldTab(async ({ store }) => {
      saved = serializeBackup(await exportBackup({ store }));
    });
    const { data } = migrateEnvelopeForward(parseBackupEnvelope(saved));

    const { store, tallies } = start();
    assert.deepEqual((await store.rows.lists.list()).map(stampOf), data.lists.map(datedStampOf));
    assert.deepEqual((await store.rows.notes.list()).map(stampOf), data.notes.map(datedStampOf));
    assert.deepEqual((await store.rows.favorites.list()).map(stampOf), data.favorites.map(datedStampOf));
    assert.deepEqual((await tallies.list()).map(stampOf), data.reviewState.map(datedStampOf));
    assert.equal((await store.rows.lists.get('l1'))?.name, 'Kurs B1');
    assert.equal((await store.rows.notes.get('n1'))?.text, 'Merken');
    assert.equal(await store.device.unsentCount(), 6, 'two of them are the deleted item and the search');
  });

  it('keeps a deletion as a deletion, without the deleted text', async () => {
    await fillOldBuild();
    const { store } = start();
    assert.deepEqual((await store.rows.listItems.list()).map((row) => row.id), ['i1']);
    const db = new KenningDb({ name });
    const saved = await db.rows('listItems').get('i2');
    db.close();
    assert.equal(saved?.deleted, true);
    assert.equal(JSON.stringify(saved).includes('Baum'), false);
  });

  it('gives a search the id that every other device and the server compute', async () => {
    await fillOldBuild();
    const { store } = start();
    const day = new Date(NOW - DAY_MS).toISOString().slice(0, 10);
    const [search] = await store.rows.history.list();
    assert.equal(search?.id, await entryId({ day, from: 'de', to: 'tr', query: 'Haus' }));
    assert.deepEqual([search?.day, search?.translation, search?.lamport], [day, 'ev', NOW_S - DAY_MS / 1000]);
  });

  it('takes the preferences over, but not the device id', async () => {
    await fillOldBuild();
    const { store } = start();
    assert.equal(await store.kv.get('sourceLanguage'), 'detect');
    assert.equal(await store.kv.get('targetLanguage'), 'tr');
    assert.equal(await store.kv.get('nudgeShownOn'), '2026-12-25');
    const list = await store.rows.lists.get('l1');
    assert.notEqual(await store.kv.get('deviceId'), list?.deviceId, 'an open old tab still signs with that one');
  });

  it('leaves the old database equal byte for byte', async () => {
    await fillOldBuild();
    const before = await dumpOldDatabase();
    const { store } = start();
    await store.rows.lists.put({ id: 'l1', name: 'Changed', languagePair: '' });
    assert.equal(await dumpOldDatabase(), before);
  });

  it('answers no question before the rows are there', async () => {
    await fillOldBuild();
    const { store } = start();
    assert.equal((await store.rows.lists.list()).length, 1);
  });

  it('works without an old database, and does not leave one behind', async () => {
    const { store } = start();
    assert.deepEqual(await store.rows.lists.list(), []);
    const names = (await indexedDB.databases()).map((database) => database.name);
    assert.equal(names.includes(OLD_DATABASE), false);
  });

  it('works with the empty database that TinyBase makes at its first start', async () => {
    const empty = await opened(indexedDB.open(OLD_DATABASE));
    empty.close();
    const { store } = start();
    assert.deepEqual(await store.rows.lists.list(), []);
  });

  it('sets a broken row aside with its text, and takes the rest', async () => {
    await fillOldBuild();
    await inOldTab(async ({ store }) => {
      store.setCell('lists', 'broken', 'entity', '{"id":"broken","name":');
      store.setCell('notes', 'n9', 'entity', JSON.stringify({ id: 'other', text: 'x' }));
    });
    const device = start();
    assert.equal((await device.store.rows.lists.list()).length, 1);
    const aside = await device.unreadable();
    assert.deepEqual(aside.map((row) => [row.source, row.id]), [['legacy:lists', 'broken'], ['legacy:notes', 'n9']]);
    assert.equal(aside[0]?.text, '{"id":"broken","name":');
  });

  it('takes the other tables when one of them is no table at all, and keeps what is in it', async () => {
    await fillOldBuild();
    const old = await opened(indexedDB.open(OLD_DATABASE));
    await opened(old.transaction('t', 'readwrite').objectStore('t').put({ k: 'notes', v: 'garbage' }));
    old.close();
    const device = start();
    assert.equal((await device.store.rows.lists.list()).length, 1);
    assert.deepEqual(await device.store.rows.notes.list(), []);
    assert.ok((await device.unreadable()).some((row) => row.text.includes('garbage')));
    assert.equal(device.oldWords.hasFailed(), false);
  });

  it('with a clock two years ahead loses no search', async () => {
    await fillOldBuild();
    await start({ now: NOW + 730 * DAY_MS }).store.rows.lists.list();
    assert.equal((await start().store.rows.history.list()).length, 1);
  });
});

describe('an edit in an old tab that is still open', () => {
  it('wins over earlier ones here, also when there were more of them', async () => {
    await fillOldBuild();
    const { store } = start({ now: NOW - 60_000 });
    for (const text of ['One', 'Two', 'Three']) await store.rows.notes.put({ id: 'n1', headwordId: 'hw1', text });
    await inOldTab(async ({ store: old }) => {
      await putLocalNote({ id: 'n1', headwordId: 'hw1', text: 'Later, in the old tab' }, { store: old, now: () => NOW });
    });
    const after = start();
    assert.equal((await after.store.rows.notes.get('n1'))?.text, 'Later, in the old tab');
    const kept = (await after.store.rows.notes.list()).filter((note) => note.keptFrom !== undefined);
    assert.deepEqual(kept.map((note) => note.text), ['Three'], 'and the text from here is kept beside it');
  });
});

describe('the flashcard results of the old build', () => {
  it('become one practice answer when the list says which languages it is in', async () => {
    await inOldTab(async ({ store }) => {
      await putLocalList({ id: 'l1', name: 'Kurs', languagePair: 'de-tr' }, { store });
      await putLocalListItem({ id: 'i1', listId: 'l1', note: '', ...word }, { store });
      await putLocalReviewState({ id: 'i1', gotItCount: 1, stillLearningCount: 2, lastReviewedAt: NOW - DAY_MS }, { store });
    });
    const { store } = start();
    const card = await store.cards.get('w:de:Haus:tr:r');
    assert.equal(card?.reps, 1);
    assert.equal(card?.lastRating, 'again');
  });
});

describe('later starts', () => {
  it('change nothing when the old build wrote nothing', async () => {
    await fillOldBuild();
    const first = start();
    await first.store.rows.lists.remove('l1');
    await first.store.rows.history.remove((await first.store.rows.history.list())[0]?.id ?? '');
    const count = await first.store.device.unsentCount();
    const second = start();
    assert.deepEqual(await second.store.rows.lists.list(), []);
    assert.deepEqual(await second.store.rows.history.list(), []);
    assert.equal(await second.store.device.unsentCount(), count);
  });

  it('bring what an old tab wrote in the meantime, and only that', async () => {
    await fillOldBuild();
    const first = start();
    await first.store.rows.notes.put({ id: 'n1', headwordId: 'hw1', text: 'Newer here' });
    await first.store.rows.favorites.remove('hw1::::tr');
    const [search] = await first.store.rows.history.list();
    await first.store.rows.history.remove(search?.id ?? '');
    await inOldTab(async ({ store }) => {
      await putLocalList({ id: 'l1', name: 'Renamed in the old tab', languagePair: '' }, { store });
      await putLocalList({ id: 'l2', name: 'Made in the old tab', languagePair: '' }, { store });
    });
    const { store } = start();
    assert.deepEqual((await store.rows.lists.list()).map((row) => row.name), ['Renamed in the old tab', 'Made in the old tab']);
    assert.equal((await store.rows.notes.get('n1'))?.text, 'Newer here');
    assert.deepEqual(await store.rows.favorites.list(), [], 'a star that was taken away stays away');
    assert.deepEqual(await store.rows.history.list(), [], 'and so does a deleted search');
  });

  it('two tabs that start at once bring each row once', async () => {
    await fillOldBuild();
    const [one, two] = [start(), start()];
    const [first, second] = await Promise.all([one.store.rows.lists.list(), two.store.rows.lists.list()]);
    assert.deepEqual(first, second);
    assert.equal(await one.store.device.unsentCount(), 6);
  });

  it('an old search log that was emptied empties nothing here', async () => {
    await fillOldBuild();
    await start().store.rows.lists.list();
    await inOldTab(async ({ store }) => {
      await clearHistory({ store });
      assert.deepEqual(await listHistory({ store }), []);
    });
    assert.equal((await start().store.rows.history.list()).length, 1);
  });
});

/** What the old build did with its list at a start: `migrate-local-history.tsx`, line for line. */
async function handOver(answer: Response): Promise<void> {
  await inOldTab(async ({ store }) => {
    const entries = await listHistory({ store });
    if (entries.length === 0) return;
    if (!answer.ok) return;
    await clearHistory({ store });
  });
}

describe('a list of searches that an old tab hands to the server', () => {
  it('stays in the browser when the address says that it has ended, and comes over at the next start', async () => {
    await fillOldBuild();
    const before = await dumpOldDatabase();
    await handOver(endedSearchHistory());
    assert.equal(await dumpOldDatabase(), before);
    assert.deepEqual((await start().store.rows.history.list()).map((row) => row.query), ['Haus']);
  });

  it('would be empty after an answer that is ok, so the case above looks at the right thing', async () => {
    await fillOldBuild();
    await handOver(Response.json({ state: 'recorded', recorded: 1 }));
    assert.deepEqual(await start().store.rows.history.list(), []);
  });
});

/** The lists that are in no account, in the database that the first one has no place for. */
async function listsBeside(): Promise<string[]> {
  const db = new KenningDb({ name: LEFT_OVER_DATABASE });
  const rows = await db.rows('lists').toArray();
  const mark = await db.kv.get('leftOver');
  db.close();
  assert.equal(mark === undefined, rows.length === 0, 'what is there is asked about');
  return rows.flatMap((row) => (row.deleted ? [] : [row.name]));
}

async function inOldTabList(listName: string, at = NOW): Promise<void> {
  await inOldTab(async ({ store }) => {
    await putLocalList({ id: listName, name: listName, languagePair: '' }, { store, now: () => at });
  });
}

describe('after an Erase', () => {
  it('nothing of before comes back, and what an old tab wrote back goes from the old database too', async () => {
    await fillOldBuild();
    erasedAt = NOW;
    const { store, unreadable } = start();
    assert.deepEqual([await store.rows.lists.list(), await store.rows.history.list(), await unreadable()], [[], [], []]);
    assert.equal(await store.device.unsentCount(), 0);
    assert.doesNotMatch(await dumpOldDatabase(), /Kurs|Merken|Haus/);
  });

  it('what the old build writes later is copied, stays on the page, and the next account is asked', async () => {
    await fillOldBuild();
    erasedAt = NOW;
    await inOldTabList('After a rollback', NOW + DAY_MS);
    const { store } = start({ now: NOW + DAY_MS });
    assert.deepEqual((await store.rows.lists.list()).map((row) => row.name), ['After a rollback']);
    assert.equal(await store.device.isLeftOver(), true);
    assert.match(await dumpOldDatabase(), /After a rollback/, 'nothing is deleted there that is new');
  });

  it('it is not given to the account that is signed in by then', async () => {
    erasedAt = NOW;
    await inOldTabList('Of whom', NOW + DAY_MS);
    account = { userId: 4, pause: null };
    const { store } = start({ now: NOW + DAY_MS });
    assert.deepEqual([await store.rows.lists.list(), await listsBeside()], [[], ['Of whom']]);
  });
});

describe('whose rows they are', () => {
  it('comes from the hint of the old build, with its pause', async () => {
    await fillOldBuild();
    account = { userId: 4, pause: { reason: 'expired', at: 5 } };
    const { store } = start();
    assert.equal(await store.device.owner(), 4);
    assert.deepEqual(await store.kv.get('syncPause'), { reason: 'expired', at: 5 });
    await assert.rejects(store.device.adopt(9), { kind: 'other-owner' });
  });

  it('stays nobody when nobody was signed in', async () => {
    await fillOldBuild();
    const { store } = start();
    assert.equal(await store.device.owner(), null);
  });

  it('keeps the rows of another account out, for good', async () => {
    const first = start();
    await first.store.device.adopt(4);
    await fillOldBuild();
    account = { userId: 9, pause: null };
    assert.deepEqual(await start().store.rows.lists.list(), []);
    account = { userId: 4, pause: null };
    const { store } = start();
    assert.deepEqual(await store.rows.lists.list(), [], 'also when the hint names the owner again');
    assert.equal(await store.device.owner(), 4);
    assert.deepEqual(await listsBeside(), ['Kurs B1'], 'and whoever signs in is asked');
  });

  it('puts them beside words that are left over already, and asks also the account that left those', async () => {
    const first = start();
    await first.store.device.adopt(4);
    await first.store.rows.lists.put({ id: 'left', name: 'Left over', languagePair: '' });
    await first.store.device.detach();
    await first.store.kv.set('leftOver', { leftBy: [9] });
    await fillOldBuild();
    account = { userId: 9, pause: null };
    const { store } = start();
    assert.deepEqual((await store.rows.lists.list()).map((row) => row.id).toSorted(), ['l1', 'left']);
    assert.equal(await store.device.owner(), null);
    assert.deepEqual(await store.kv.get('leftOver'), { leftBy: [] });
  });

  it('keeps out what a guest wrote in an old tab after the owner signed out there', async () => {
    const first = start();
    await first.store.device.adopt(4);
    await fillOldBuild();
    account = null;
    const { store } = start();
    assert.deepEqual(await store.rows.lists.list(), []);
    assert.equal(await store.device.unsentCount(), 0);
    assert.deepEqual(await listsBeside(), ['Kurs B1']);
  });

  it('gives them to an account that has had the browser for itself', async () => {
    const first = start();
    await first.store.device.adopt(4);
    account = { userId: 4, pause: { reason: 'expired', at: 5 } };
    await inOldTabList('Written today');
    assert.deepEqual((await start().store.rows.lists.list()).map((row) => row.name), ['Written today']);
    assert.deepEqual(await listsBeside(), []);
  });

  const doubts: { why: string; happens: (store: DeviceStore['store']) => Promise<void> }[] = [
    { why: 'is signed out now', happens: async () => void (account = { userId: 4, pause: { reason: 'signed-out', at: 5 } }) },
    { why: 'has once signed out here', happens: (store) => store.kv.set('wasLeft', true) },
    { why: 'does not have the cookie', happens: async () => void (account = { userId: 4, pause: { reason: 'other-account', at: 5 } }) },
    { why: 'shares the browser with another account', happens: async () => (await opened(indexedDB.open(accountDatabase(9)))).close() },
    { why: 'signed in again after an Erase', happens: async () => void (erasedAt = NOW - DAY_MS) },
  ];
  for (const { why, happens } of doubts) {
    it(`leaves them over when the account ${why}`, async () => {
      const { store } = start();
      await store.device.adopt(4);
      account = { userId: 4, pause: null };
      await happens(store);
      await inOldTabList('Of whom');
      assert.deepEqual(await start().store.rows.lists.list(), []);
      assert.deepEqual(await listsBeside(), ['Of whom']);
    });
  }

  it('copies them also while the page shows another account, and once', async () => {
    const shared = { account: () => ({ userId: 9, pause: null }), erasedAt: () => null, first: name };
    const page = () => createDeviceStore({ fold: countingFold, now: () => NOW, name: accountDatabase(9), oldBuild: shared });
    await inOldTabList('Of whom');
    assert.deepEqual(await page().store.rows.lists.list(), []);
    assert.deepEqual(await listsBeside(), ['Of whom']);
    const beside = createDeviceStore({ fold: countingFold, now: () => NOW, name: LEFT_OVER_DATABASE });
    await beside.store.rows.lists.remove('Of whom');
    await page().store.rows.lists.list();
    assert.deepEqual(await listsBeside(), [], 'a row that was copied is not copied again');
  });
});

/** What waits its turn. Making a database is an upgrade, and the browser lets one page at a time do that. */
function upgradesAsked(context: TestContext): string[] {
  const asked: string[] = [];
  const open = indexedDB.open.bind(indexedDB);
  context.mock.method(indexedDB, 'open', (database: string, version?: number) => {
    const request = open(database, version);
    request.addEventListener('upgradeneeded', () => asked.push(database));
    return request;
  });
  return asked;
}

describe('many pages that start at the same time', () => {
  it('never make the old database only to see that there is none', async (context) => {
    await start().store.rows.lists.list();
    const asked = upgradesAsked(context);
    const pages = Array.from({ length: 30 }, () => start());
    await Promise.all(pages.map(({ store }) => store.rows.lists.list()));
    assert.deepEqual(asked, [], 'each would wait for all the others, and after five seconds say that words are missing');
    assert.equal(pages.some(({ oldWords }) => oldWords.hasFailed()), false);
  });

  it('do not make one to see whether other accounts have words here either', async (context) => {
    account = { userId: 4, pause: null };
    await inOldTabList('Of the account');
    const asked = upgradesAsked(context);
    assert.equal((await start().store.rows.lists.list()).length, 1);
    assert.deepEqual(asked, [name]);
  });

  it('copy the old words when the old database answers late, and then say no longer that they are missing', { timeout: 20_000 }, async (context) => {
    await inOldTabList('Slow');
    const errors = context.mock.method(console, 'error', () => undefined);
    const tab = await opened(indexedDB.open(OLD_DATABASE));
    // It waits for the tab, and every page that asks later waits for it.
    const upgrade = indexedDB.open(OLD_DATABASE, tab.version + 1);
    context.mock.timers.enable({ apis: ['setTimeout'] });
    const { store, oldWords } = start();
    const heard: boolean[] = [];
    const hasCome = new Promise<void>((resolve) => {
      oldWords.subscribe(() => {
        heard.push(oldWords.hasFailed());
        if (!oldWords.hasFailed()) resolve();
      });
    });

    const lists = store.rows.lists.list();
    for (let turn = 0; turn < 50; turn += 1) await new Promise((resolve) => setImmediate(resolve));
    context.mock.timers.tick(5000);
    assert.deepEqual(await lists, [], 'the page does not wait for ever');
    assert.deepEqual(heard, [true]);
    assert.equal(errors.mock.callCount(), 1);

    upgrade.addEventListener('success', () => upgrade.result.close());
    tab.close();
    await hasCome;
    assert.deepEqual((await store.rows.lists.list()).map((row) => row.name), ['Slow']);
    assert.deepEqual(heard, [true, false]);
  });
});

describe('a migration that fails', () => {
  it('does not lock the reader out, and is tried again at the next start', async (context) => {
    await fillOldBuild();
    const errors = context.mock.method(console, 'error', () => undefined);
    account = { userId: 4, pause: null };
    const broken = createDeviceStore({
      fold: countingFold,
      name,
      oldBuild: {
        account: () => {
          throw new Error('localStorage is blocked');
        },
        erasedAt: () => null,
      },
    });
    await broken.store.rows.notes.put({ id: 'mine', headwordId: null, text: 'still works' });
    assert.ok(errors.mock.callCount() > 0, 'and it is reported');
    assert.equal(broken.oldWords.hasFailed(), true, 'and the shell can say so');
    const { store } = start();
    assert.equal((await store.rows.lists.list()).length, 1);
    assert.equal((await store.rows.notes.get('mine'))?.text, 'still works');
  });

  it('can be tried again from the same page, and the old words can be saved as they are', async (context) => {
    await fillOldBuild();
    context.mock.method(console, 'error', () => undefined);
    let isBlocked = true;
    const { store, oldWords } = createDeviceStore({
      fold: countingFold,
      name,
      oldBuild: {
        account: () => {
          if (isBlocked) throw new Error('localStorage is blocked');
          return null;
        },
        erasedAt: () => null,
      },
    });
    const seen: boolean[] = [];
    oldWords.subscribe(() => seen.push(oldWords.hasFailed()));
    await store.rows.lists.list();
    assert.match((await oldWords.dump()) ?? '', /Kurs B1/);
    await assert.rejects(oldWords.copyAgain(), /blocked/);
    assert.equal(oldWords.hasFailed(), true);
    isBlocked = false;
    await oldWords.copyAgain();
    assert.deepEqual(seen, [true, false]);
    assert.deepEqual((await store.rows.lists.list()).map((row) => row.name), ['Kurs B1']);
  });
});
