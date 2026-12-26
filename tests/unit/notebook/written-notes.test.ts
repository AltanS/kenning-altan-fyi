/** The Notes tab: every note of the reader and the way to where it stands. And how long a note may be. */
import { beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { noteLength } from '#app/components/notebook/note-length';
import { deleteNote, writtenNotes, type WrittenNote } from '#app/components/notebook/written-notes';
import { entryAddress } from '#app/lib/page/fragment';
import { createMemoryStore } from '#app/lib/store/memory';
import { NOTE_CHARS } from '#app/lib/store/note-limit';
import type { NoteRow, Store } from '#app/lib/store/ports';
import { ROW_BYTES } from '#app/lib/sync/wire';
import { countingFold, entry, listItem, NOW } from '../store/fixtures';

let store: Store;
beforeEach(() => {
  store = createMemoryStore({ fold: countingFold, now: () => NOW });
});

async function write(fields: Partial<NoteRow>): Promise<void> {
  await store.rows.notes.put({ id: 'n1', headwordId: null, text: 'Mine', ...fields });
}

const shown = async (): Promise<Pick<WrittenNote, 'text' | 'word' | 'place'>[]> =>
  (await writtenNotes(store)).map(({ text, word, place }) => ({ text, word, place }));

/** The rows get new stamps with each write. */
const withoutRows = (notes: readonly WrittenNote[]) => notes.map(({ rows: _rows, ...note }) => note);

describe('the notes of the reader', () => {
  it('stand there with their lookup and the way back to it', async () => {
    const lookup = { ...entry('h1', NOW), query: 'Wie geht’s?' };
    await store.rows.history.put(lookup);
    await write({ entryId: 'h1' });
    assert.deepEqual(await shown(), [{ text: 'Mine', word: 'Wie geht’s?', place: entryAddress(lookup) }]);
  });

  it('stay when the lookup is gone, because it was old or the pages were cleared', async () => {
    await store.rows.history.put(entry('h1', NOW));
    await write({ entryId: 'h1' });
    await store.rows.history.remove('h1');
    const [row] = await store.rows.notes.list();
    assert.deepEqual(await writtenNotes(store), [
      { id: 'n1', text: 'Mine', at: NOW, word: null, isKept: false, place: null, rows: { notes: [row], listItems: [] } },
    ]);
  });

  it('show the note of a word on two lists once, and the other text of a third list too', async () => {
    await store.rows.listItems.put(listItem('i1', { note: 'with a garden' }));
    await store.rows.listItems.put(listItem('i2', { listId: 'l2', note: 'with a garden' }));
    await store.rows.listItems.put(listItem('i3', { listId: 'l3', note: 'with a door' }));
    assert.deepEqual(await shown(), [
      { text: 'with a garden', word: 'Haus', place: '/saved' },
      { text: 'with a door', word: 'Haus', place: '/saved' },
    ]);
  });

  it('show a note of the old app with its word, when a saved word still knows it', async () => {
    await store.rows.listItems.put(listItem('i1', { headwordId: 'hw1', lemma: 'Haus' }));
    await write({ headwordId: 'hw1' });
    await write({ id: 'n2', headwordId: 'unknown' });
    assert.deepEqual((await shown()).map((note) => note.word), ['Haus', null]);
  });

  it('show a text that was kept with no place, also when its lookup is there', async () => {
    await store.rows.history.put(entry('h1', NOW));
    await write({ entryId: 'h1', keptFrom: { collection: 'notes', id: 'n0', word: null } });
    const [note] = await writtenNotes(store);
    assert.deepEqual([note?.isKept, note?.word, note?.place], [true, 'h1', null]);
  });

  it('can be deleted, and the delete can be taken back', async () => {
    await write({ keptFrom: { collection: 'listItems', id: 'i1', word: 'Haus' } });
    const before = await writtenNotes(store);
    const undo = await deleteNote({ store, note: before[0]! });
    assert.deepEqual(await writtenNotes(store), []);
    await undo();
    assert.deepEqual(withoutRows(await writtenNotes(store)), withoutRows(before));
  });

  it('can be taken back after two taps on the button, by either of the two notices', async () => {
    await write({});
    const [note] = await writtenNotes(store);
    const undos = [await deleteNote({ store, note: note! }), await deleteNote({ store, note: note! })];
    for (const undo of undos.toReversed()) {
      await undo();
      assert.deepEqual((await shown()).map(({ text }) => text), ['Mine']);
    }
  });

  it('can be taken back on a list too when the text was gone already, but a word that left the list stays away', async () => {
    await store.rows.listItems.put(listItem('i1', { note: 'with a garden' }));
    await store.rows.listItems.put(listItem('i2', { listId: 'l2', note: 'with a garden' }));
    const [note] = await writtenNotes(store);
    await deleteNote({ store, note: note! });
    await store.rows.listItems.remove('i2');
    const undo = await deleteNote({ store, note: note! });
    await undo();
    assert.deepEqual((await store.rows.listItems.list()).map(({ id, note: text }) => [id, text]), [['i1', 'with a garden']]);
  });

  it('leave a newer text in their place alone, also when the reader takes the delete back', async () => {
    await write({});
    const [note] = await writtenNotes(store);
    await write({ text: 'Newer' });
    const undo = await deleteNote({ store, note: note! });
    assert.deepEqual((await shown()).map(({ text }) => text), ['Newer']);
    await undo();
    assert.deepEqual((await shown()).map(({ text }) => text), ['Newer']);
  });

  it('can be deleted on every list at once, and the word stays on them', async () => {
    await store.rows.listItems.put(listItem('i1', { note: 'with a garden' }));
    await store.rows.listItems.put(listItem('i2', { listId: 'l2', note: 'with a garden' }));
    const undo = await deleteNote({ store, note: (await writtenNotes(store))[0]! });
    assert.deepEqual([await writtenNotes(store), (await store.rows.listItems.list()).length], [[], 2]);
    await undo();
    assert.deepEqual((await store.rows.listItems.list()).map((item) => item.note), ['with a garden', 'with a garden']);
  });
});

describe('the length of a note', () => {
  const full = 'a'.repeat(NOTE_CHARS);

  it('is shown before the note is full, and not while there is room', () => {
    assert.deepEqual(noteLength({ note: 'a'.repeat(NOTE_CHARS - 201), initial: '' }), { left: null, canSave: true });
    assert.deepEqual(noteLength({ note: 'a'.repeat(NOTE_CHARS - 200), initial: '' }), { left: 200, canSave: true });
    assert.deepEqual(noteLength({ note: `${full}  \n`, initial: '' }), { left: 0, canSave: true });
  });

  it('ends at the limit, but an old note above it can be made shorter', () => {
    assert.deepEqual(noteLength({ note: `${full}aa`, initial: '' }), { left: -2, canSave: false });
    assert.deepEqual(noteLength({ note: `${full}aa`, initial: `${full}aaa` }), { left: -2, canSave: true });
    assert.deepEqual(noteLength({ note: `${full}aaaa`, initial: `${full}aaa` }), { left: -4, canSave: false });
  });

  it('fits the row of a saved word on the server, in every script', () => {
    // Three bytes is the most that one character of JavaScript needs in UTF-8.
    const item = listItem('i1', { note: '語'.repeat(NOTE_CHARS), translationSnapshot: 'x'.repeat(500) });
    assert.ok(new TextEncoder().encode(JSON.stringify(item)).length < ROW_BYTES.listItems);
  });
});
