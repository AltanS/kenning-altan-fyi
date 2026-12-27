import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { noteDay, noteHead, parseNoteBody } from '../../../app/components/notebook/notes-model.ts';
import { matchesQuery, practisedAs, selectWords, type SavedWord } from '../../../app/components/notebook/saved-model.ts';
import { learnerItemId } from '../../../app/lib/store/ports.ts';

const word = (lemma: string, at: number, from: SavedWord['from'] = 'tr'): SavedWord => ({
  key: lemma,
  lemma,
  from,
  to: 'en',
  meaning: 'm',
  favorite: null,
  noteRow: null,
  items: [],
  note: '',
  at,
});

describe('saved words', () => {
  it('finds a Turkish dotless i from a capital I', () => {
    assert.ok(matchesQuery(word('ılık', 1), 'ILIK'));
  });

  it('finds a word by the note on it', () => {
    const noted = { ...word('anahtar', 1), note: 'Anna has the second one' };
    assert.ok(matchesQuery(noted, 'anna'));
    assert.ok(!matchesQuery(noted, 'ben'));
  });

  it('knows its row in practice, and none while its language is not known', () => {
    assert.equal(practisedAs(word('su', 1)), learnerItemId({ lang: 'tr', lemma: 'su', glossLang: 'en' }));
    assert.equal(practisedAs(word('su', 1, null)), null);
  });

  it('sorts newest first or by the alphabet', () => {
    const words = [word('b', 1), word('a', 0), word('c', 2)];
    const shown = (order: 'newest' | 'az') => selectWords({ words, filter: { kind: 'all' }, query: '', order }).map((w) => w.lemma);
    assert.deepEqual(shown('newest'), ['c', 'b', 'a']);
    assert.deepEqual(shown('az'), ['a', 'b', 'c']);
  });
});

describe('kept notes', () => {
  it('never trusts a body: a wrong shape is unreadable and no body is unanswered', () => {
    assert.equal(parseNoteBody({ kind: 'room', body: { nope: 1 } }).kind, 'unreadable');
    assert.equal(parseNoteBody({ kind: 'sentence-notes', body: 'text' }).kind, 'unreadable');
    assert.equal(parseNoteBody({ kind: 'explanation', body: null }).kind, 'unanswered');
  });

  it('marks only a sentence title with a language', () => {
    assert.equal(noteHead({ kind: 'sentence-notes', title: 'x', from: 'de', to: 'en', body: null }).titleLang, 'de');
    assert.equal(noteHead({ kind: 'explanation', title: 'x', from: 'de', to: 'en', body: null }).titleLang, null);
  });

  it('writes the day before the month in English', () => {
    assert.equal(noteDay(Date.UTC(2026, 10, 4, 12), 'en'), '4 November');
  });
});
