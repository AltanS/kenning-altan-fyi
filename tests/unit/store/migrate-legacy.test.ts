/** The rows of the old build come over, every one of them, at every start, and the old database stays as it is. */
import 'fake-indexeddb/auto';
import { beforeEach, describe, it } from 'node:test';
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
import { KenningDb } from '#app/lib/store/db';
import { createDeviceStore, type DeviceStore } from '#app/lib/store/dexie-store';
import { entryId } from '#app/lib/store/entry-id';
import { OLD_DATABASE } from '#app/lib/store/legacy-file';
import type { OldBuild } from '#app/lib/store/migrate-legacy';
import type { Stamp } from '#app/lib/store/ports';
import { DAY_MS } from '#app/lib/tutor/types';
import { countingFold, NOW } from './fixtures';
import { dumpOldDatabase, forgetOldDatabase, inOldTab, opened } from './old-build';

let devices = 0;
let name = '';
let account: ReturnType<OldBuild['account']> = null;
let erasedAt = 0;

beforeEach(async () => {
  devices += 1;
  name = `migrated-${devices}`;
  account = null;
  erasedAt = 0;
  await forgetOldDatabase();
});

/** The new build starts on this device, once more. */
function start(): DeviceStore {
  return createDeviceStore({
    fold: countingFold,
    now: () => NOW,
    name,
    oldBuild: { account: () => account, erasedAt: () => erasedAt },
  });
}

const clock = { now: () => NOW - DAY_MS };
const word = { headwordId: 'hw1', senseId: null, lemma: 'Haus', translationSnapshot: 'ev' };

function stampOf({ id, lamport, deviceId, updatedAt }: { id: string } & Omit<Stamp, 'deleted'>) {
  return { id, lamport, deviceId, updatedAt };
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
  it('brings every row with its id and its stamp', async () => {
    await fillOldBuild();
    let saved = '';
    await inOldTab(async ({ store }) => {
      saved = serializeBackup(await exportBackup({ store }));
    });
    const { data } = migrateEnvelopeForward(parseBackupEnvelope(saved));

    const { store, tallies } = start();
    assert.deepEqual((await store.rows.lists.list()).map(stampOf), data.lists.map(stampOf));
    assert.deepEqual((await store.rows.notes.list()).map(stampOf), data.notes.map(stampOf));
    assert.deepEqual((await store.rows.favorites.list()).map(stampOf), data.favorites.map(stampOf));
    assert.deepEqual((await tallies.list()).map(stampOf), data.reviewState.map(stampOf));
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
    const [entry] = await store.rows.history.list();
    assert.equal(entry?.id, await entryId({ day, from: 'de', to: 'tr', query: 'Haus' }));
    assert.deepEqual([entry?.day, entry?.translation, entry?.lamport], [day, 'ev', 1]);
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
    const [entry] = await first.store.rows.history.list();
    await first.store.rows.history.remove(entry?.id ?? '');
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

describe('after an Erase', () => {
  it('ignores what an old tab writes back, but not what is newer', async () => {
    await fillOldBuild();
    erasedAt = NOW - 1000;
    await inOldTab(async ({ store }) => {
      await putLocalList({ id: 'new', name: 'After the erase', languagePair: '' }, { store, now: () => NOW });
    });
    const { store } = start();
    assert.deepEqual((await store.rows.lists.list()).map((row) => row.id), ['new']);
    assert.deepEqual(await store.rows.history.list(), []);
    assert.equal(await store.device.unsentCount(), 1);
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
        erasedAt: () => 0,
      },
    });
    await broken.store.rows.notes.put({ id: 'mine', headwordId: null, text: 'still works' });
    assert.ok(errors.mock.callCount() > 0, 'and it is reported');
    const { store } = start();
    assert.equal((await store.rows.lists.list()).length, 1);
    assert.equal((await store.rows.notes.get('mine'))?.text, 'still works');
  });
});
