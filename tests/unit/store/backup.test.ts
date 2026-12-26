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
import { BackupError, parseBackup, readBackup, type BackupFile } from '#app/lib/store/backup';
import { exportFile, hasAnythingToExport, importFile } from '#app/lib/store/device-files';
import { KenningDb } from '#app/lib/store/db';
import { createDeviceStore, type DeviceStore } from '#app/lib/store/dexie-store';
import { HISTORY_MAX_AGE_DAYS } from '#app/lib/store/ports';
import type { ImportResult } from '#app/lib/store/restore';
import { SYNC_COLLECTIONS } from '#app/lib/sync/wire';
import { DAY_MS } from '#app/lib/tutor/types';
import { answer, confirmedClock, countingFold, document, entry, learnerItem, list, listItem, NOW, NOW_S } from './fixtures';
import { forgetOldDatabase, inOldTab } from './old-build';

let devices = 0;
let device: DeviceStore;
let time = NOW;
beforeEach(() => {
  time = NOW;
  device = newDevice();
});

function newDevice(name = nextName()): DeviceStore {
  return createDeviceStore({ fold: countingFold, clock: confirmedClock(() => time), name });
}

function nextName(): string {
  devices += 1;
  return `backup-${devices}`;
}

function backupOf(source: DeviceStore): Promise<BackupFile> {
  return readBackup({ source, now: () => NOW });
}

const NONE = { words: 0, lists: 0, notes: 0, courses: 0, answers: 0 };
const NOTHING: ImportResult = { added: NONE, here: NONE, newerHere: 0, noPlace: 0, unreadable: 0 };

async function restore({ text, target }: { text: string; target: DeviceStore }): Promise<ImportResult> {
  return target.importBackup(parseBackup(text));
}

/** The file of a device, to change it like somebody with a text editor. */
async function editableFile(source: DeviceStore) {
  return JSON.parse(JSON.stringify(await backupOf(source)));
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

/** Everything but the stamps. */
function contentOf(file: BackupFile) {
  return JSON.parse(JSON.stringify(file.data, (key, value) => (STAMP.has(key) ? undefined : value)));
}
const STAMP = new Set(['lamport', 'updatedAt', 'deviceId']);

describe('an import', () => {
  it('wins over a deletion, on this device and on the others', async () => {
    await device.store.rows.lists.put(list('l1'));
    const text = JSON.stringify(await backupOf(device));
    await device.store.rows.lists.remove('l1');
    assert.deepEqual(await restore({ text, target: device }), { ...NOTHING, added: { ...NONE, lists: 1 } });
    assert.equal((await device.store.rows.lists.get('l1'))?.lamport, NOW_S + 2);
  });

  it('never replaces what was written after the file was made, here and on the other devices, and counts it', async () => {
    await device.store.rows.notes.put({ id: 'n1', headwordId: null, text: 'January' });
    await device.store.rows.lists.put(list('same'));
    const text = JSON.stringify(await backupOf(device));
    time += 150 * DAY_MS;
    await device.store.rows.notes.put({ id: 'n1', headwordId: null, text: 'June' });
    assert.deepEqual(await restore({ text, target: device }), { ...NOTHING, here: { ...NONE, notes: 1, lists: 1 }, newerHere: 1 });
    assert.equal((await device.store.rows.notes.get('n1'))?.text, 'June');

    const other = newDevice();
    await restore({ text, target: other });
    assert.equal((await other.store.rows.notes.get('n1'))?.lamport, NOW_S, 'the row keeps its time, so it loses against June everywhere');
  });

  it('replaces what is older here', async () => {
    const other = newDevice();
    await device.store.rows.notes.put({ id: 'n1', headwordId: null, text: 'Older' });
    time += DAY_MS;
    await other.store.rows.notes.put({ id: 'n1', headwordId: null, text: 'Newer' });
    await restore({ text: JSON.stringify(await backupOf(other)), target: device });
    assert.equal((await device.store.rows.notes.get('n1'))?.text, 'Newer');
  });

  it('adds nothing twice, also not an answer that stands in the file twice', async () => {
    await device.store.reviews.append(answer('e1'));
    const file = await editableFile(device);
    file.data.reviews.push(answer('e2'), answer('e2'));
    const text = JSON.stringify(file);
    assert.deepEqual(await restore({ text, target: device }), { ...NOTHING, added: { ...NONE, answers: 1 }, here: { ...NONE, answers: 1 } });
    assert.deepEqual(await restore({ text, target: device }), { ...NOTHING, here: { ...NONE, answers: 2 } });
    assert.equal((await device.store.cards.get('c:house:de:r'))?.reps, 2);
  });

  it('leaves out rows that nobody can read, counts them, and keeps nothing of them for later', async () => {
    const other = newDevice();
    await fill(other);
    const file = await editableFile(other);
    file.data.reviews[0].kind = 'something';
    file.data.history[0].from = 'fr';
    file.data.notes.push('no row at all');
    const result = await restore({ text: JSON.stringify(file), target: device });
    assert.equal(result.unreadable, 3);
    assert.equal((await device.store.rows.lists.list()).length, 1);
    assert.equal((await device.store.rows.notes.list()).length, 1);
    assert.deepEqual((await backupOf(device)).data.unreadable, []);
  });

  it('writes nothing at all when it breaks in the middle', async () => {
    const other = newDevice();
    await fill(other);
    const text = JSON.stringify(await backupOf(other));
    const name = nextName();
    // The fold runs after the rows are written, inside the same transaction.
    const breaks = createDeviceStore({ clock: confirmedClock(), name, fold: () => { throw new Error('the tab was closed'); } });
    await assert.rejects(restore({ text, target: breaks }), /closed/);
    assert.equal(await hasAnythingToExport(newDevice(name)), false);
  });

  it('counts in words, lists, notes and answers, and a word only once', async () => {
    const other = newDevice();
    // "Haus" is on a page, saved, and in a list. "h1" is a lookup, and "kapı" is in practice.
    await fill(other);
    await other.store.rows.history.put({ ...entry('again', NOW), query: 'Haus' });
    const text = JSON.stringify(await backupOf(other));
    const all = { words: 3, lists: 1, notes: 2, courses: 0, answers: 1 };
    assert.deepEqual(await restore({ text, target: device }), { ...NOTHING, added: all });
    assert.deepEqual(await restore({ text, target: device }), { ...NOTHING, here: all });

    // One of the three rows of "Haus" is gone here. It comes back, so the word came in and was not here.
    await device.store.rows.favorites.remove('f1');
    assert.deepEqual(await restore({ text, target: device }), { ...NOTHING, added: { ...NONE, words: 1 }, here: { ...all, words: 2 } });
  });

  it('counts a page and its word in practice as one word', async () => {
    const other = newDevice();
    await other.store.rows.history.put({ ...entry('h1', NOW), query: 'Haus' });
    await other.store.rows.items.put({ ...learnerItem('li1', 'tr'), entryId: 'h1' });
    const text = JSON.stringify(await backupOf(other));
    assert.deepEqual((await restore({ text, target: device })).added, { ...NONE, words: 1 });
  });

  it('does not count a lookup that the history does not keep, and says how many there were', async () => {
    const file = await editableFile(device);
    file.data.history.push(entry('new', NOW), entry('old', NOW - (HISTORY_MAX_AGE_DAYS + 1) * DAY_MS));
    const text = JSON.stringify(file);
    assert.deepEqual(await restore({ text, target: device }), { ...NOTHING, added: { ...NONE, words: 1 }, noPlace: 1 });
    assert.deepEqual((await device.store.rows.history.list()).map((row) => row.id), ['new']);
  });

  it('refuses what is no file of this app, and changes nothing', async () => {
    await device.store.rows.lists.put(list('mine'));
    const before = JSON.stringify(await backupOf(device));
    const cut = before.slice(0, -20);
    for (const text of ['', '{', '{"hello":"my secret"}', '[]', cut]) {
      await assert.rejects(importFile(new Blob([text]), device), (cause) => {
        assert.ok(cause instanceof BackupError);
        assert.equal(cause.kind, 'not-ours');
        assert.doesNotMatch(cause.message, /secret|mine/, 'the text of a file goes into no log');
        return true;
      });
    }
    assert.equal(JSON.stringify(await backupOf(device)), before);
  });

  it('takes no stamp from the far future, which would win over every later edit', async () => {
    await device.store.rows.lists.put(list('l1'));
    const file = await editableFile(device);
    file.data.lists[0].lamport = 2 ** 40;
    const other = newDevice();
    await restore({ text: JSON.stringify(file), target: other });
    time += DAY_MS;
    assert.equal((await other.store.rows.lists.put(list('l1', 'Tomorrow'))).lamport, NOW_S + DAY_MS / 1000);
  });

  it('refuses a file of a newer build', async () => {
    const text = JSON.stringify({ ...(await editableFile(device)), schemaVersion: 5 });
    await assert.rejects(async () => restore({ text, target: device }), { kind: 'newer', message: /version 5/ });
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

  it('comes in without the rows that nobody can read', async () => {
    const file = JSON.parse(await oldFile());
    file.data.history[0].from = 'fr';
    const { added, unreadable } = await restore({ text: JSON.stringify(file), target: device });
    assert.deepEqual({ added, unreadable }, { added: { ...NONE, words: 1, lists: 1 }, unreadable: 1 });
    assert.equal((await device.store.rows.lists.list()).length, 1);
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

describe('a row that this build could not read', () => {
  it('is tried again at each start, so an update brings it back', async () => {
    const name = nextName();
    const older = newDevice(name);
    await older.store.rows.lists.list();
    const db = new KenningDb({ name });
    // An older build has put these aside. This one can read all but the last.
    const wire = { c: 'lists', id: 'a', l: NOW_S, d: 'laptop', u: NOW, del: false, p: { name: 'From the server', languagePair: '' } };
    await db.quarantine.bulkPut([
      { source: 'server:lists', id: 'a', text: JSON.stringify(wire) },
      { source: 'legacy:notes', id: 'n', text: JSON.stringify({ id: 'n', headwordId: 'h', text: 'Old', lamport: 2, deviceId: 'old', updatedAt: NOW, deleted: false }) },
      { source: 'backup:favorites', id: 'f', text: '{"id":"f"}' },
    ]);
    db.close();
    const updated = newDevice(name);
    assert.deepEqual((await updated.store.rows.lists.list()).map((row) => row.name), ['From the server']);
    assert.deepEqual((await updated.store.rows.notes.list()).map((row) => row.text), ['Old']);
    assert.deepEqual((await updated.unreadable()).map((row) => row.id), ['f']);
    assert.equal(await updated.store.device.unsentCount(), 1, 'the server has the list, and not the note');
  });
});
