/** The function names that the old screens still call, on the new store. */
import 'fake-indexeddb/auto';
import { beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  clearHistory,
  createPrimaryStore,
  deleteLocalList,
  favoriteId,
  getLanguagePair,
  getLocalList,
  getLocalReviewState,
  getNudgeShownOn,
  isFavorite,
  listFavorites,
  listHistory,
  listLocalListItems,
  listLocalLists,
  listLocalNotes,
  markNudgeShown,
  putFavorite,
  putLocalList,
  putLocalListItem,
  putLocalNote,
  putLocalReviewState,
  removeFavorite,
  setLanguagePair,
} from '#app/lib/local-store';
import { createDeviceStore } from '#app/lib/store/dexie-store';
import type { Store } from '#app/lib/store/ports';
import { countingFold, entry, listItem, NOW } from './fixtures';

let store: Store;
beforeEach(() => {
  store = createPrimaryStore({ fold: countingFold, now: () => NOW });
});

const word = { headwordId: 'hw1', senseId: null, lemma: 'Haus', translationSnapshot: 'ev' };

describe('lists', () => {
  it('are made, renamed and deleted with their items', async () => {
    await putLocalList({ id: 'l1', name: 'Kurs', languagePair: '' }, { store });
    await putLocalList({ id: 'l1', name: 'Kurs B1', languagePair: '' }, { store });
    await putLocalListItem({ id: 'i1', listId: 'l1', note: '', ...word }, { store });
    assert.deepEqual((await listLocalLists({ store })).map((row) => [row.name, row.lamport]), [['Kurs B1', 2]]);
    await deleteLocalList('l1', { store });
    assert.equal(await getLocalList('l1', { store }), null);
    assert.deepEqual(await listLocalListItems({ store }), []);
  });

  it('an old screen does not take away what only the new store knows', async () => {
    await store.rows.listItems.put(listItem('i1', { headwordId: 'hw1', from: 'de', to: 'tr' }));
    await putLocalListItem({ id: 'i1', listId: 'l1', note: 'mit Garten', ...word }, { store });
    const saved = await store.rows.listItems.get('i1');
    assert.deepEqual([saved?.note, saved?.from, saved?.to], ['mit Garten', 'de', 'tr']);
  });

  it('a word without a headword on the server is not for the old screens, and stays', async () => {
    await store.rows.listItems.put(listItem('i1', { headwordId: null }));
    await store.rows.notes.put({ id: 'n1', headwordId: null, text: 'Merken' });
    await putLocalNote({ id: 'n2', headwordId: 'hw1', text: 'Sehen' }, { store });
    assert.deepEqual(await listLocalListItems({ store }), []);
    assert.deepEqual((await listLocalNotes({ store })).map((note) => note.id), ['n2']);
    assert.equal((await store.rows.listItems.list()).length, 1);
  });
});

describe('the star', () => {
  it('goes on and off, and keeps the id that the old build gave it', async () => {
    await putFavorite({ ...word, from: 'de', to: 'tr' }, { store });
    const key = { headwordId: 'hw1', senseId: null, to: 'tr' };
    assert.equal(favoriteId(key), 'hw1::::tr');
    assert.equal(await isFavorite(key, { store }), true);
    assert.deepEqual((await listFavorites({ store })).map((row) => row.lemma), ['Haus']);
    await removeFavorite(favoriteId(key), { store });
    assert.equal(await isFavorite(key, { store }), false);
  });

  it('refuses a language that the app does not serve', async () => {
    await assert.rejects(putFavorite({ ...word, from: 'fr', to: 'tr' }, { store }), /served languages/);
  });
});

describe('the old hand-over of the search log', () => {
  it('finds nothing to hand over, and deletes nothing', async () => {
    await store.rows.history.put(entry('h1', NOW));
    assert.deepEqual(await listHistory(), []);
    await clearHistory();
    assert.equal((await store.rows.history.list()).length, 1);
  });
});

describe('the flashcards', () => {
  it('count per list item, on this device only', async () => {
    const { store: device, tallies } = createDeviceStore({ fold: countingFold, now: () => NOW, name: 'facade-tallies' });
    await putLocalReviewState({ id: 'i1', gotItCount: 1, stillLearningCount: 0, lastReviewedAt: NOW }, { tallies });
    await putLocalReviewState({ id: 'i1', gotItCount: 2, stillLearningCount: 0, lastReviewedAt: NOW }, { tallies });
    assert.equal((await getLocalReviewState('i1', { tallies }))?.gotItCount, 2);
    assert.equal(await device.device.unsentCount(), 0);
  });
});

describe('preferences', () => {
  it('the language pair is whole or not there', async () => {
    assert.equal(await getLanguagePair({ store }), null);
    await store.kv.set('sourceLanguage', 'de');
    assert.equal(await getLanguagePair({ store }), null);
    await setLanguagePair({ source: 'detect', target: 'tr' }, { store });
    assert.deepEqual(await getLanguagePair({ store }), { source: 'detect', target: 'tr' });
  });

  it('the nudge remembers its day', async () => {
    assert.equal(await getNudgeShownOn({ store }), null);
    await markNudgeShown('2026-12-26', { store });
    assert.equal(await getNudgeShownOn({ store }), '2026-12-26');
  });
});
