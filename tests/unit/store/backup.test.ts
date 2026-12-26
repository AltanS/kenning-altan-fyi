/** The export file holds everything that is on the device, and the way back in loses nothing. */
import 'fake-indexeddb/auto';
import { beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  exportBackup as exportOldBackup,
  putFavorite,
  putLocalList,
  putLocalListItem,
  putLocalReviewState,
  recordSearch,
  serializeBackup as serializeOldBackup,
} from '#app/lib/local-store/tinybase';
import { parseBackup, readBackup, writeBackup, type BackupFile } from '#app/lib/store/backup';
import { exportFile, hasAnythingToExport, importFile } from '#app/lib/store/device-files';
import { createDeviceStore, type DeviceStore } from '#app/lib/store/dexie-store';
import { SYNC_COLLECTIONS } from '#app/lib/sync/wire';
import { DAY_MS } from '#app/lib/tutor/types';
import { answer, countingFold, document, entry, learnerItem, list, listItem, NOW } from './fixtures';
import { forgetOldDatabase, inOldTab } from './old-build';

let devices = 0;
let device: DeviceStore;
beforeEach(() => {
  device = newDevice();
});

function newDevice(): DeviceStore {
  devices += 1;
  return createDeviceStore({ fold: countingFold, now: () => NOW, name: `backup-${devices}` });
}

function backupOf(source: DeviceStore): Promise<BackupFile> {
  return readBackup({ source, now: () => NOW });
}

async function restore({ text, target }: { text: string; target: DeviceStore }): Promise<void> {
  await writeBackup({ target, file: await parseBackup(text) });
}

async function fill({ store, tallies }: DeviceStore): Promise<void> {
  await store.rows.lists.put(list('l1'));
  await store.rows.listItems.put(listItem('i1'));
  await store.rows.notes.put({ id: 'n1', headwordId: null, text: 'Merken' });
  await store.rows.favorites.put({ id: 'f1', headwordId: null, senseId: null, lemma: 'Haus', translationSnapshot: 'ev', from: 'de', to: 'tr' });
  await store.rows.history.put({ ...entry('h1', NOW), local: { gloss: 'text of an imported dictionary' } });
  await store.rows.documents.put(document('d1'));
  await store.rows.items.put(learnerItem('li1', 'tr'));
  await store.reviews.append(answer('e1'));
  await tallies.put({ id: 'i9', gotItCount: 1, stillLearningCount: 0, lastReviewedAt: NOW });
}

describe('an export', () => {
  it('has a place for everything that syncs, and for what does not', async () => {
    const { data } = await backupOf(device);
    assert.deepEqual(Object.keys(data).toSorted(), [...SYNC_COLLECTIONS, 'tallies', 'unreadable'].toSorted());
  });

  it('comes back on another device with the same content', async () => {
    await fill(device);
    const file = await backupOf(device);
    const other = newDevice();
    const text = JSON.stringify(file);
    await restore({ text, target: other });
    const restored = await backupOf(other);
    assert.deepEqual(contentOf(restored), contentOf(file));
    assert.equal((await other.store.cards.get('c:house:de:r'))?.reps, 1, 'the cards are folded again');
    assert.equal(await other.store.device.unsentCount(), 8, 'and all of it goes to the account');
  });

  it('holds no text of an imported dictionary', async () => {
    await fill(device);
    assert.equal(JSON.stringify(await backupOf(device)).includes('imported dictionary'), false);
  });

  it('holds nothing that the reader deleted', async () => {
    await device.store.rows.notes.put({ id: 'n1', headwordId: null, text: 'my secret' });
    await device.store.rows.notes.remove('n1');
    assert.equal(await hasAnythingToExport(device), false);
    assert.equal(JSON.stringify(await backupOf(device)).includes('n1'), false);
  });

  it('is a file with the day in its name, and the device remembers when it was made', async () => {
    await fill(device);
    const saved: { name: string; text: string }[] = [];
    await exportFile({ source: device, now: () => NOW, save: (file) => saved.push(file) });
    assert.deepEqual(saved.map((file) => file.name), ['kenning-2026-12-26.json']);
    assert.equal(await device.store.kv.get('lastExportAt'), NOW);

    const other = newDevice();
    await importFile(new Blob([saved[0]?.text ?? '']), other);
    assert.equal((await other.store.rows.lists.list()).length, 1);
  });

  it('that failed does not count as one', async () => {
    await assert.rejects(exportFile({ source: device, save: failToSave }), /no download/);
    assert.equal(await device.store.kv.get('lastExportAt'), undefined);
  });
});

function failToSave(): never {
  throw new Error('no download');
}

/** Everything but the stamps, which are new on a new device. */
function contentOf(file: BackupFile) {
  return JSON.parse(JSON.stringify(file.data, (key, value) => (STAMP.has(key) ? undefined : value)));
}
const STAMP = new Set(['lamport', 'updatedAt', 'deviceId']);

describe('an import', () => {
  it('wins over a deletion, on this device and on the others', async () => {
    await device.store.rows.lists.put(list('l1'));
    const file = await backupOf(device);
    await device.store.rows.lists.remove('l1');
    await writeBackup({ target: device, file });
    assert.equal((await device.store.rows.lists.get('l1'))?.lamport, 3);
  });

  it('adds no answer twice', async () => {
    await device.store.reviews.append(answer('e1'));
    const file = await backupOf(device);
    await writeBackup({ target: device, file });
    assert.equal((await device.store.cards.get('c:house:de:r'))?.reps, 1);
  });

  it('writes nothing of a file that is broken anywhere', async () => {
    const other = newDevice();
    await fill(other);
    const file = JSON.parse(JSON.stringify(await backupOf(other)));
    file.data.reviews[0].kind = 'something';
    await assert.rejects(restore({ text: JSON.stringify(file), target: device }));
    await assert.rejects(restore({ text: '{', target: device }));
    assert.equal(await hasAnythingToExport(device), false);
  });

  it('refuses a file of a newer build', async () => {
    const file = JSON.parse(JSON.stringify(await backupOf(device)));
    await assert.rejects(restore({ text: JSON.stringify({ ...file, schemaVersion: 5 }), target: device }), /version 5/);
  });
});

describe('a file of the old build', () => {
  const word = { headwordId: 'hw1', senseId: null, lemma: 'Haus', translationSnapshot: 'ev' };

  async function oldFile(): Promise<string> {
    await forgetOldDatabase();
    let text = '';
    await inOldTab(async ({ store }) => {
      const options = { store, now: () => NOW - DAY_MS };
      await putLocalList({ id: 'l1', name: 'Kurs', languagePair: 'de-tr' }, options);
      await putLocalListItem({ id: 'i1', listId: 'l1', note: '', ...word }, options);
      await putFavorite({ ...word, from: 'de', to: 'tr' }, options);
      await putLocalReviewState({ id: 'i1', gotItCount: 1, stillLearningCount: 0, lastReviewedAt: NOW - DAY_MS }, options);
      await recordSearch({ query: 'Haus', from: 'de', to: 'tr', headwordId: 'hw1', translation: 'ev' }, options);
      text = serializeOldBackup(await exportOldBackup({ store }));
    });
    return text;
  }

  it('comes in whole', async () => {
    await restore({ text: await oldFile(), target: device });
    const { store, tallies } = device;
    assert.deepEqual((await store.rows.lists.list()).map((row) => row.name), ['Kurs']);
    assert.deepEqual((await store.rows.favorites.list()).map((row) => row.lemma), ['Haus']);
    assert.deepEqual((await store.rows.history.list()).map((row) => row.query), ['Haus']);
    assert.equal((await tallies.get('i1'))?.gotItCount, 1);
    assert.equal((await store.cards.get('w:de:Haus:tr:r'))?.reps, 1);
  });

  for (const version of [1, 2]) {
    it(`also as version ${version}, which had fewer tables`, async () => {
      const file = JSON.parse(await oldFile());
      delete file.data.favorites;
      if (version === 1) delete file.data.reviewState;
      await restore({ text: JSON.stringify({ ...file, schemaVersion: version }), target: device });
      assert.equal((await device.store.rows.listItems.list()).length, 1);
    });
  }
});
