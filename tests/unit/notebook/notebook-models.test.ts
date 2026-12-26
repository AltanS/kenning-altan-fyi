import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { noteDay, parseNoteBody, titleLang } from '../../../app/components/notebook/notes-model.ts';
import { matchesQuery, practiceStatus, selectWords, type SavedWord } from '../../../app/components/notebook/saved-model.ts';
import { wordKey, type Card } from '../../../app/lib/tutor/types.ts';
import type { LearnerItem } from '../../../app/lib/store/ports.ts';

const word = (lemma: string, at: number, from: SavedWord['from'] = 'tr'): SavedWord => ({
  key: lemma,
  lemma,
  from,
  to: 'en',
  meaning: 'm',
  favorite: null,
  items: [],
  at,
});

describe('saved words', () => {
  it('finds a Turkish dotless i from a capital I', () => {
    assert.ok(matchesQuery(word('ılık', 1), 'ILIK'));
  });

  it('sorts newest first or by the alphabet', () => {
    const words = [word('b', 1), word('a', 0), word('c', 2)];
    const shown = (order: 'newest' | 'az') => selectWords({ words, filter: { kind: 'all' }, query: '', order }).map((w) => w.lemma);
    assert.deepEqual(shown('newest'), ['c', 'b', 'a']);
    assert.deepEqual(shown('az'), ['a', 'b', 'c']);
  });

  it('says when a word comes back', () => {
    const item: LearnerItem = {
      id: '1', lang: 'tr', lemma: 'su', glossLang: 'en', gloss: 'water', glossSource: 'list', conceptId: null, source: 'starred',
      entryId: null, context: null, contextGloss: null, contextForm: null, addedAt: 0, lookups: 1, lastLookupAt: 0,
    };
    const card: Card = { itemKey: '', kind: 'word', status: 'active', firstDay: 1, lastDay: 1, dueDay: 1, stability: 1, difficulty: 1, reps: 1, lapses: 0, lastRating: 'good' };
    const key = wordKey({ lang: 'tr', lemma: 'su', glossLang: 'en', direction: 'r' });
    const status = (dueDay: number | null) =>
      practiceStatus({ word: word('su', 1), items: [item], cards: new Map(dueDay === null ? [] : [[key, { ...card, dueDay }]]), today: 10 });
    assert.deepEqual(status(null), { kind: 'waiting' });
    assert.deepEqual(status(8), { kind: 'today' });
    assert.deepEqual(status(11), { kind: 'tomorrow' });
    assert.deepEqual(status(14), { kind: 'days', days: 4 });
    assert.deepEqual(practiceStatus({ word: word('su', 1), items: [], cards: new Map(), today: 10 }), { kind: 'none' });
  });
});

describe('kept notes', () => {
  it('never trusts a body: a wrong shape is unreadable and no body is unanswered', () => {
    assert.equal(parseNoteBody({ kind: 'room', body: { nope: 1 } }).kind, 'unreadable');
    assert.equal(parseNoteBody({ kind: 'sentence-notes', body: 'text' }).kind, 'unreadable');
    assert.equal(parseNoteBody({ kind: 'explanation', body: null }).kind, 'unanswered');
  });

  it('marks only a sentence title with a language', () => {
    assert.equal(titleLang({ kind: 'sentence-notes', from: 'de' }), 'de');
    assert.equal(titleLang({ kind: 'explanation', from: 'de' }), undefined);
  });

  it('writes the day before the month in English', () => {
    assert.equal(noteDay(Date.UTC(2026, 10, 4, 12), 'en'), '4 November');
  });
});
