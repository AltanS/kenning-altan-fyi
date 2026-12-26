import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { filterFragment, listAddress, readFilterFragment } from '../../../app/components/notebook/list-address.ts';
import { loadSavedPage } from '../../../app/components/notebook/load-saved.ts';
import { createList, moveToList, removeFromList, toggleStar, writeNote } from '../../../app/components/notebook/saved-actions.ts';
import { noteItem, notesOf, selectWords, type SavedWord } from '../../../app/components/notebook/saved-model.ts';
import { createMemoryStore } from '../../../app/lib/store/memory.ts';
import { favoriteId, type Store } from '../../../app/lib/store/ports.ts';

async function words(store: Store): Promise<SavedWord[]> {
  return (await loadSavedPage({ store, today: 1 })).entries.map((entry) => entry.word);
}

async function newestFirst(store: Store): Promise<string[]> {
  return selectWords({ words: await words(store), filter: { kind: 'all' }, query: '', order: 'newest' }).map((word) => word.lemma);
}

async function wordOf(store: Store, lemma: string): Promise<SavedWord> {
  const found = (await words(store)).find((word) => word.lemma === lemma);
  assert.ok(found, lemma);
  return found;
}

/** "old" is saved on a list first, "young" later. The clock moves on with every write. */
async function seeded({ addedAt }: { addedAt: boolean }) {
  let clock = 0;
  const store = createMemoryStore({ now: () => (clock += 100) });
  const listId = await createList({ store, name: 'Market' });
  for (const [index, lemma] of ['old', 'young'].entries()) {
    const row = { headwordId: null, senseId: null, lemma, translationSnapshot: 'x', from: 'tr', to: 'en' } as const;
    const day = addedAt ? { addedAt: index + 1 } : {};
    await store.rows.listItems.put({ id: lemma, listId, note: '', ...row, ...day });
  }
  return { store, listId };
}

describe('newest first', () => {
  for (const addedAt of [true, false]) {
    const rows = addedAt ? 'rows with addedAt' : 'rows of the old app without it';

    it(`stays put when the star goes on and off, ${rows}`, async () => {
      const { store } = await seeded({ addedAt });
      assert.deepEqual(await newestFirst(store), ['young', 'old']);
      await toggleStar({ store, word: await wordOf(store, 'old') });
      assert.deepEqual(await newestFirst(store), ['young', 'old']);
      await toggleStar({ store, word: await wordOf(store, 'old') });
      assert.deepEqual(await newestFirst(store), ['young', 'old']);
    });

    it(`stays put when the note is edited or the word changes lists, ${rows}`, async () => {
      const { store, listId } = await seeded({ addedAt });
      const item = noteItem(await wordOf(store, 'old'), null);
      assert.ok(item);
      await writeNote({ store, item, note: 'n' });
      assert.deepEqual(await newestFirst(store), ['young', 'old']);
      const other = await createList({ store, name: 'Trip' });
      await moveToList({ store, word: await wordOf(store, 'old'), listId: other });
      assert.deepEqual(await newestFirst(store), ['young', 'old']);
      await toggleStar({ store, word: await wordOf(store, 'old') });
      await removeFromList({ store, word: await wordOf(store, 'old'), listId: other });
      assert.deepEqual(await newestFirst(store), ['young', 'old']);
      assert.equal((await store.rows.listItems.where('listId', listId)).length, 1);
    });
  }

  it('uses the day a word was saved, not the day its row was last written', async () => {
    const { store } = await seeded({ addedAt: true });
    await store.rows.favorites.put({ id: favoriteId({ lemma: 'old', from: 'tr', to: 'en' }), headwordId: null, senseId: null, lemma: 'old', translationSnapshot: 'x', from: 'tr', to: 'en', addedAt: 1 });
    assert.deepEqual(await newestFirst(store), ['young', 'old']);
  });
});

describe('the note of a word', () => {
  it('writes to the item whose note is read, and leaves the other notes alone', async () => {
    const { store, listId } = await seeded({ addedAt: true });
    const other = await createList({ store, name: 'Trip' });
    const row = { headwordId: null, senseId: null, lemma: 'old', translationSnapshot: 'x', from: 'tr', to: 'en' } as const;
    await store.rows.listItems.put({ id: 'second', listId: other, note: 'kept', ...row });
    const word = await wordOf(store, 'old');
    assert.equal(noteItem(word, null)?.id, 'second');
    assert.equal(noteItem(word, listId)?.id, 'old');
    await writeNote({ store, item: noteItem(word, listId)!, note: '  mine ' });
    assert.deepEqual(notesOf(await wordOf(store, 'old'), null).toSorted(), ['kept', 'mine']);
  });
});

describe('the address of a list', () => {
  it('keeps the list in the fragment and reads it back', () => {
    assert.equal(listAddress('a b&c'), '/saved#list=a+b%26c');
    assert.deepEqual(readFilterFragment(new URL(listAddress('a b&c'), 'https://x.invalid').hash), { kind: 'list', listId: 'a b&c' });
    for (const filter of [{ kind: 'all' }, { kind: 'starred' }] as const) assert.deepEqual(readFilterFragment(filterFragment(filter)), filter);
    assert.deepEqual(readFilterFragment('#list='), { kind: 'all' });
  });
});
