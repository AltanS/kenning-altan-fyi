/**
 * "1 note" in a count is one entry on the Notes page. The counts stand in Settings, in the question about words
 * that are in no account, before an Erase, after an import and after a sign-in. They read rows, and the page
 * reads the rows in its own way, so each case asks both.
 */
import { beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { wordNoteId } from '#app/components/notebook/saved-model';
import { writtenNotes } from '#app/components/notebook/written-notes';
import { countHere } from '#app/components/settings/data-section';
import { createMemoryStore } from '#app/lib/store/memory';
import type { NoteRow, Store } from '#app/lib/store/ports';
import { countForReader, type RowOf } from '#app/lib/store/reader-counts';
import { aCourse, aCourseRow } from '../own-course/courses';
import { countingFold, document, entry, listItem, NOW } from './fixtures';

let store: Store;
beforeEach(() => {
  store = createMemoryStore({ fold: countingFold, now: () => NOW });
});

const HAUS = { lemma: 'Haus', from: 'de', to: 'tr' } as const;

async function star(): Promise<void> {
  await store.rows.favorites.put({ id: 'f1', headwordId: null, senseId: null, translationSnapshot: 'ev', ...HAUS });
}

async function note(fields: Partial<NoteRow>): Promise<void> {
  await store.rows.notes.put({ id: 'n1', headwordId: null, text: 'with a garden', ...fields });
}

/** Everything that the store holds, as the question and the import read it. */
async function allRows(): Promise<RowOf[]> {
  const [notes, listItems, documents, favorites, history] = await Promise.all([
    store.rows.notes.list(),
    store.rows.listItems.list(),
    store.rows.documents.list(),
    store.rows.favorites.list(),
    store.rows.history.list(),
  ]);
  return [
    ...notes.map((row) => ({ collection: 'notes', row }) as const),
    ...listItems.map((row) => ({ collection: 'listItems', row }) as const),
    ...documents.map((row) => ({ collection: 'documents', row }) as const),
    ...favorites.map((row) => ({ collection: 'favorites', row }) as const),
    ...history.map((row) => ({ collection: 'history', row }) as const),
  ];
}

async function assertNotes(expected: number): Promise<void> {
  const onThePage = (await writtenNotes(store)).length + (await store.rows.documents.list()).length;
  const { notes } = countForReader({ rows: await allRows(), events: [] });
  const { counts } = await countHere(store);
  assert.deepEqual({ onThePage, inTheQuestion: notes, inSettings: counts.notes }, { onThePage: expected, inTheQuestion: expected, inSettings: expected });
}

describe('a note in a count is an entry on the Notes page', () => {
  it('when it stands on a word in a list', async () => {
    await store.rows.listItems.put(listItem('i1', { lemma: 'istasyon', from: 'tr', to: 'en', note: 'where the train stops' }));
    await assertNotes(1);
  });

  it('and not when the word in the list has none', async () => {
    await store.rows.listItems.put(listItem('i1'));
    await assertNotes(0);
  });

  it('once, when the word has the same text in two lists, and the other text of a third list too', async () => {
    await store.rows.listItems.put(listItem('i1', { note: 'with a garden' }));
    await store.rows.listItems.put(listItem('i2', { listId: 'l2', note: 'with a garden' }));
    await assertNotes(1);
    await store.rows.listItems.put(listItem('i3', { listId: 'l3', note: 'with a door' }));
    await assertNotes(2);
  });

  it('once, when it stands on the word itself and in a list', async () => {
    await star();
    await note({ id: wordNoteId(HAUS) ?? '' });
    await store.rows.listItems.put(listItem('i1', { note: 'with a garden' }));
    await assertNotes(1);
  });

  it('for each word, also when two words have the same text, or the language of one is not known', async () => {
    await store.rows.listItems.put(listItem('i1', { note: 'with a garden' }));
    await store.rows.listItems.put(listItem('i2', { lemma: 'Hof', note: 'with a garden' }));
    await store.rows.listItems.put(listItem('i3', { from: null, note: 'with a garden' }));
    await store.rows.listItems.put(listItem('i4', { listId: 'l2', from: null, note: 'with a garden' }));
    await assertNotes(3);
  });

  it('when the word is so long that its note has no row of its own', async () => {
    const lemma = 'a'.repeat(300);
    await store.rows.listItems.put(listItem('i1', { lemma, note: 'long' }));
    await store.rows.listItems.put(listItem('i2', { listId: 'l2', lemma, note: 'long' }));
    await assertNotes(1);
  });

  it('when it stands on a lookup, has lost its place, or is a text that the reader kept', async () => {
    await store.rows.history.put(entry('h1', NOW));
    await note({ id: 'n:h1', entryId: 'h1' });
    await note({ id: 'kept:1', keptFrom: { collection: 'listItems', id: 'i1', word: 'Haus' } });
    await store.rows.documents.put(document('d1'));
    await assertNotes(3);
  });

  it('and never an own course, which is counted by itself', async () => {
    await store.rows.documents.put(document('d1'));
    await store.rows.documents.put(aCourseRow(aCourse()));
    const { notes, courses } = countForReader({ rows: await allRows(), events: [] });
    const { counts } = await countHere(store);
    assert.deepEqual({ notes, courses }, { notes: 1, courses: 1 });
    assert.deepEqual({ notes: counts.notes, courses: counts.courses }, { notes: 1, courses: 1 });
  });
});
