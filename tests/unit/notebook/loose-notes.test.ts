/** The notes that have no other place to stand, and how long a note may be. */
import { beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { deleteNote, looseNotes } from '#app/components/notebook/loose-notes';
import { noteLength } from '#app/components/notebook/note-length';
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

describe('the notes without a place', () => {
  it('do not show a note that stands on its lookup', async () => {
    await store.rows.history.put(entry('h1', NOW));
    await write({ entryId: 'h1' });
    assert.deepEqual(await looseNotes(store), []);
  });

  it('show it when the lookup is gone, because it was old or deleted', async () => {
    await store.rows.history.put(entry('h1', NOW));
    await write({ entryId: 'h1' });
    await store.rows.history.remove('h1');
    assert.deepEqual(await looseNotes(store), [{ id: 'n1', text: 'Mine', at: NOW, word: null, isKept: false }]);
  });

  it('show a note of the old app with its word, when a saved word still knows it', async () => {
    await store.rows.listItems.put(listItem('i1', { headwordId: 'hw1', lemma: 'Haus' }));
    await write({ headwordId: 'hw1' });
    await write({ id: 'n2', headwordId: 'unknown' });
    assert.deepEqual((await looseNotes(store)).map((note) => note.word), ['Haus', null]);
  });

  it('show a text that was kept, also when its lookup is there', async () => {
    await store.rows.history.put(entry('h1', NOW));
    await write({ entryId: 'h1', keptFrom: { collection: 'notes', id: 'n0', word: null } });
    const [note] = await looseNotes(store);
    assert.deepEqual([note?.isKept, note?.word], [true, 'h1']);
  });

  it('can be deleted, and the delete can be taken back', async () => {
    await write({ keptFrom: { collection: 'listItems', id: 'i1', word: 'Haus' } });
    const before = await looseNotes(store);
    const undo = await deleteNote({ store, id: 'n1' });
    assert.deepEqual(await looseNotes(store), []);
    await undo();
    assert.deepEqual(await looseNotes(store), before);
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
