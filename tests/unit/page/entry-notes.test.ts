/** The reader's own line on a lookup: where it shows, how it is found, and that it goes and comes back with its entry. */
import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';

import { deleteEntry } from '#app/components/page/delete-entry';
import { noteOnLookup, notesByEntry, writeEntryNote } from '#app/lib/page/entry-notes';
import { matchesEntry } from '#app/lib/page/entry-text';
import { learnWord } from '#app/lib/page/record';
import type { EntryRow, Store } from '#app/lib/store/ports';
import { DAY, MONDAY, pageStore } from './fixtures';

const lookup = (id: string, at: number, fields: Partial<EntryRow> = {}): EntryRow => ({
  id,
  day: `day of ${id}`,
  at,
  query: 'Schlüssel',
  from: 'de',
  to: 'en',
  headwordId: null,
  translation: 'key',
  ...fields,
});

let store: Store;
beforeEach(async () => {
  store = pageStore({ now: MONDAY });
  await store.rows.history.put(lookup('monday', MONDAY));
  await writeEntryNote(store, { entryId: 'monday', found: null, text: 'Anna has the second one' });
});

const textOn = async (entryId: string): Promise<string | undefined> => (await noteOnLookup(store, entryId))?.text;

describe('the note on a lookup', () => {
  it('shows on the same lookup of a later day, which is what the full entry opens', async () => {
    await store.rows.history.put(lookup('tuesday', MONDAY + DAY));
    assert.equal(await textOn('tuesday'), 'Anna has the second one');
  });

  it('shows on no other text and in no other direction', async () => {
    await store.rows.history.put(lookup('other', MONDAY, { query: 'Tür' }));
    await store.rows.history.put(lookup('turkish', MONDAY, { to: 'tr' }));
    assert.deepEqual([await textOn('other'), await textOn('turkish')], [undefined, undefined]);
  });

  it('is changed and taken away where it stands, also from another day', async () => {
    await store.rows.history.put(lookup('tuesday', MONDAY + DAY));
    await writeEntryNote(store, {
      entryId: 'tuesday',
      found: await noteOnLookup(store, 'tuesday'),
      text: 'Ben has it',
    });
    assert.deepEqual(notesByEntry(await store.rows.notes.list()), new Map([['monday', 'Ben has it']]));
    await writeEntryNote(store, { entryId: 'tuesday', found: await noteOnLookup(store, 'tuesday'), text: '' });
    assert.deepEqual(await store.rows.notes.list(), []);
  });

  it('is the own one when each day has one', async () => {
    await store.rows.history.put(lookup('tuesday', MONDAY + DAY));
    await writeEntryNote(store, { entryId: 'tuesday', found: null, text: 'Lost again' });
    assert.deepEqual([await textOn('monday'), await textOn('tuesday')], ['Anna has the second one', 'Lost again']);
  });

  it('is not a text that a newer one replaced', async () => {
    const kept = { id: 'kept', headwordId: null, text: 'older', entryId: 'monday' };
    await store.rows.notes.put({ ...kept, keptFrom: { collection: 'notes', id: 'n:monday', word: null } });
    assert.deepEqual([...notesByEntry(await store.rows.notes.list()).values()], ['Anna has the second one']);
  });
});

describe('a field that stands open while the note changes', () => {
  it('writes over the note that it was opened with, and the newer one is kept', async () => {
    const found = await noteOnLookup(store, 'monday');
    await writeEntryNote(store, { entryId: 'monday', found, text: 'From another tab' });
    await writeEntryNote(store, { entryId: 'monday', found, text: 'Typed here' });
    assert.equal(await textOn('monday'), 'Typed here');
    assert.deepEqual((await store.rows.notes.list()).map((row) => row.text).toSorted(), ['From another tab', 'Typed here']);
  });

  it('takes away only the text that stood in it', async () => {
    const found = await noteOnLookup(store, 'monday');
    await writeEntryNote(store, { entryId: 'monday', found, text: 'From another tab' });
    await writeEntryNote(store, { entryId: 'monday', found, text: '' });
    assert.deepEqual((await store.rows.notes.list()).map((row) => row.text), ['From another tab']);
  });
});

describe('a search in the notebook', () => {
  it('finds an entry by its note, by the letters of either language', () => {
    const entry = lookup('monday', MONDAY, { to: 'tr', translation: 'anahtar' });
    assert.equal(matchesEntry(entry, { search: 'anna', note: 'Anna has the second one' }), true);
    assert.equal(matchesEntry(entry, { search: 'IŞIK', note: 'ışıkta' }), true);
    assert.equal(matchesEntry(entry, { search: 'anna', note: null }), false);
  });
});

describe('deleting one entry', () => {
  it('takes it off the page with its note, and undo brings both back', async () => {
    await store.rows.history.put(lookup('other', MONDAY, { query: 'Tür' }));
    const before = await store.rows.history.get('monday');
    const undo = await deleteEntry(store, 'monday');
    assert.deepEqual(
      (await store.rows.history.list()).map(({ id }) => id),
      ['other'],
    );
    assert.deepEqual(await store.rows.notes.list(), []);
    await undo();
    const back = await store.rows.history.get('monday');
    assert.deepEqual(
      [back?.query, back?.translation, back?.day, back?.at],
      [before?.query, before?.translation, before?.day, before?.at],
    );
    assert.equal(await textOn('monday'), 'Anna has the second one');
  });

  it('leaves the word in practice', async () => {
    const word = {
      lang: 'de',
      lemma: 'Schlüssel',
      glossLang: 'en',
      gloss: 'key',
      glossSource: 'list',
      conceptId: 'key',
    } as const;
    await learnWord(store, { word, source: 'looked-up', entryId: 'monday', context: null, now: MONDAY });
    await deleteEntry(store, 'monday');
    assert.equal((await store.rows.items.list()).length, 1);
  });
});
