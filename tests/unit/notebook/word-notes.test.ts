/** The note on a saved word that is on no list. It is a row of its own, because a star has no place for a text. */
import { beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { loadSavedPage } from '#app/components/notebook/load-saved';
import { deleteNote, looseNotes } from '#app/components/notebook/loose-notes';
import { createList, deleteWord, moveToList, toggleStar, writeNote } from '#app/components/notebook/saved-actions';
import { notePlace, notesOf, wordNoteId, wordOfNoteId, type SavedWord } from '#app/components/notebook/saved-model';
import { createMemoryStore } from '#app/lib/store/memory';
import { favoriteId, type Store } from '#app/lib/store/ports';

const HAUS = { headwordId: null, senseId: null, lemma: 'Haus', translationSnapshot: 'house', from: 'de', to: 'en' } as const;

let store: Store;
beforeEach(async () => {
  store = createMemoryStore();
  await store.rows.favorites.put({ id: favoriteId(HAUS), ...HAUS });
});

async function onlyWord(): Promise<SavedWord> {
  const { words } = await loadSavedPage({ store });
  assert.equal(words.length, 1);
  return words[0]!;
}

async function note(text: string): Promise<void> {
  const place = notePlace(await onlyWord(), null);
  assert.ok(place, 'a starred word has a place for a note');
  await writeNote({ store, place, note: text });
}

describe('a note on a starred word that is on no list', () => {
  it('is written, read, changed, and goes away when it is empty', async () => {
    await note('  with a garden ');
    assert.deepEqual(notesOf(await onlyWord(), null), ['with a garden']);
    await note('with a door');
    assert.deepEqual(notesOf(await onlyWord(), null), ['with a door']);
    assert.equal((await store.rows.notes.list()).length, 1);
    await note(' ');
    assert.deepEqual([notesOf(await onlyWord(), null), await store.rows.notes.list()], [[], []]);
  });

  it('stays with the word when it moves to a list, and an edit there changes the same note', async () => {
    await note('with a garden');
    const listId = await createList({ store, name: 'Market' });
    await moveToList({ store, word: await onlyWord(), listId });
    assert.deepEqual(notesOf(await onlyWord(), listId), ['with a garden']);
    await note('with a door');
    assert.deepEqual(notesOf(await onlyWord(), listId), ['with a door']);
  });

  it('goes with the word when it is deleted, and undo brings both back', async () => {
    await note('with a garden');
    const undo = await deleteWord({ store, word: await onlyWord() });
    assert.deepEqual([(await loadSavedPage({ store })).words, await store.rows.notes.list()], [[], []]);
    await undo();
    assert.deepEqual(notesOf(await onlyWord(), null), ['with a garden']);
  });

  it('is not lost with the star: it stands under Notes with its word, and is on the word again after a new star', async () => {
    await note('with a garden');
    assert.deepEqual(await looseNotes(store), []);
    await toggleStar({ store, word: await onlyWord() });
    const [loose] = await looseNotes(store);
    assert.deepEqual([loose?.word, loose?.text, loose?.isKept], ['Haus', 'with a garden', false]);
    await store.rows.favorites.put({ id: favoriteId(HAUS), ...HAUS });
    assert.deepEqual([notesOf(await onlyWord(), null), await looseNotes(store)], [['with a garden'], []]);
  });

  it('names its word when a text from another device took its place', async () => {
    await note('newer');
    const id = wordNoteId(HAUS)!;
    await store.rows.notes.put({ id: 'kept:1', headwordId: null, text: 'older', keptFrom: { collection: 'notes', id, word: null } });
    assert.deepEqual((await looseNotes(store)).map(({ word, text, isKept }) => [word, text, isKept]), [['Haus', 'older', true]]);
    await deleteNote({ store, id: 'kept:1' });
    assert.deepEqual(notesOf(await onlyWord(), null), ['newer']);
  });

  it('is offered only where its id can name the word', async () => {
    const lemma = 'a: b\nc';
    assert.equal(wordOfNoteId(wordNoteId({ lemma, from: 'tr', to: 'de' })!), lemma);
    assert.equal(wordOfNoteId('n1'), null);
    assert.equal(wordNoteId({ lemma: 'Haus', from: null, to: 'en' }), null);
    assert.equal(wordNoteId({ lemma: 'x'.repeat(200), from: 'de', to: 'en' }), null);
  });
});
