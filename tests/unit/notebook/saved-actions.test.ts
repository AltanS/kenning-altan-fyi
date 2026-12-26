import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import { loadSavedPage } from '../../../app/components/notebook/load-saved.ts';
import { createList, deleteList, deleteWord, moveToList, removeFromList, renameList, toggleStar } from '../../../app/components/notebook/saved-actions.ts';
import { favoriteId, type Store } from '../../../app/lib/store/ports.ts';
import { createMemoryStore } from '../../../app/lib/store/memory.ts';

async function seeded(): Promise<{ store: Store; listId: string }> {
  const store = createMemoryStore();
  const listId = await createList({ store, name: 'Market' });
  const word = { headwordId: null, senseId: null, lemma: 'domates', translationSnapshot: 'tomato', from: 'tr', to: 'en' } as const;
  await store.rows.favorites.put({ id: favoriteId(word), ...word });
  await store.rows.listItems.put({ id: 'item', listId, note: 'ripe', ...word });
  await store.reviews.append({ kind: 'known', ref: 'k', id: 'e1', itemKey: 'k', at: 1, day: 1, deviceId: 'd' });
  return { store, listId };
}

async function onlyWord(store: Store) {
  const page = await loadSavedPage({ store, today: 100 });
  assert.equal(page.entries.length, 1);
  return page.entries[0]!.word;
}

describe('the writes of /saved', () => {
  it('delete takes the star and every list away, and undo brings both back', async () => {
    const { store } = await seeded();
    const undo = await deleteWord({ store, word: await onlyWord(store) });
    assert.equal((await loadSavedPage({ store, today: 100 })).entries.length, 0);
    await undo();
    const word = await onlyWord(store);
    assert.notEqual(word.favorite, null);
    assert.equal(word.items[0]?.note, 'ripe');
  });

  it('move leaves the word in exactly one list, keeps the note, and can be undone', async () => {
    const { store, listId } = await seeded();
    const other = await createList({ store, name: 'Trip' });
    const undo = await moveToList({ store, word: await onlyWord(store), listId: other });
    const moved = await onlyWord(store);
    assert.deepEqual(moved.items.map((item) => [item.listId, item.note]), [[other, 'ripe']]);
    await undo();
    assert.deepEqual((await onlyWord(store)).items.map((item) => item.listId), [listId]);
  });

  it('a deleted list comes back with its words', async () => {
    const { store, listId } = await seeded();
    const undo = await deleteList({ store, listId });
    assert.equal(await store.rows.lists.get(listId), null);
    assert.equal((await onlyWord(store)).items.length, 0);
    await undo();
    assert.equal((await store.rows.lists.get(listId))?.name, 'Market');
    assert.equal((await onlyWord(store)).items.length, 1);
  });

  it('none of them writes a review event', async () => {
    const { store, listId } = await seeded();
    const before = (await store.reviews.since(0)).length;
    await toggleStar({ store, word: await onlyWord(store) });
    await toggleStar({ store, word: await onlyWord(store) });
    await renameList({ store, list: (await store.rows.lists.get(listId))!, name: 'Bazaar' });
    await (await removeFromList({ store, word: await onlyWord(store), listId }))();
    await moveToList({ store, word: await onlyWord(store), listId: await createList({ store, name: 'x' }) });
    await deleteWord({ store, word: await onlyWord(store) });
    assert.equal((await store.reviews.since(0)).length, before);
  });

  it('no notebook component appends to the review log, which covers the cover switch', () => {
    const directory = fileURLToPath(new URL('../../../app/components/notebook/', import.meta.url));
    const sources = readdirSync(directory, { encoding: 'utf8' }).map((name) => readFileSync(directory + name, 'utf8'));
    assert.ok(sources.some((source) => source.includes('useCover')), 'the scan must reach the cover switch');
    assert.deepEqual(sources.filter((source) => /reviews\s*\.\s*append/.test(source)), []);
  });
});
