/** What the Vocabulary section counts and shows. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { topicCounts } from '#app/components/practice/vocab/topic-packs';
import { countStack, wordStack, type WordStack } from '#app/components/practice/vocab/word-stack';
import type { LanguageContent } from '#app/components/practice/content/language-content';
import type { LearnerItem } from '#app/lib/store/ports';
import { foldCard } from '#app/lib/tutor/schedule/fold';
import { conceptKey, DAY_MS, type Card, type ReviewEvent } from '#app/lib/tutor/types';
import { answer } from '../tutor/events';
import { concept, content, NOW, TODAY, word, wordKeyOf } from './helpers';

const list = [
  concept('bread', { tr: 'ekmek', en: 'bread' }, { topic: 'food' }),
  concept('water', { tr: 'su', en: 'water' }, { topic: 'food' }),
  concept('house', { tr: 'ev', en: 'house' }),
];
const from = content({ concepts: list });

const listKey = (conceptId: string, direction: 'r' | 'p' = 'p'): string =>
  conceptKey({ conceptId, lang: 'tr', direction });

function cardOf(itemKey: string, day: number, more: ReviewEvent[] = []): Card {
  const card = foldCard(itemKey, [answer({ id: `${itemKey}${day}`, itemKey, day }), ...more]);
  assert.ok(card !== null);
  return card;
}

const stackOf = (
  rows: readonly LearnerItem[],
  cards: readonly Card[] = [],
  of: LanguageContent = from,
): WordStack => wordStack({ rows, cards, content: of, glossLang: 'en', today: TODAY });

const names = (words: WordStack['own']) => words.map(({ lemma, state }) => [lemma, state]);

describe('the words of the learner', () => {
  it('are counted as saved, due and practised', () => {
    const rows = [word('durak'), word('kitap'), word('okul')];
    const stack = stackOf(rows, [cardOf(wordKeyOf('durak'), TODAY - 9), cardOf(wordKeyOf('kitap'), TODAY)]);
    assert.deepEqual(countStack(stack), { saved: 3, due: 1, practised: 2 });
  });

  it('start with nothing, and say so with zeros', () => {
    assert.deepEqual(countStack(stackOf([])), { saved: 0, due: 0, practised: 0 });
  });

  it('leave out the words of another language', () => {
    const stack = stackOf([word('Haus', { id: 'de', lang: 'de' })], [cardOf('w:de:Haus:en:r', TODAY - 9)]);
    assert.deepEqual(countStack(stack), { saved: 0, due: 0, practised: 0 });
  });

  it('stand with the newest first', () => {
    const rows = [
      word('eski', { lastLookupAt: NOW - 5 * DAY_MS }),
      word('yeni', { lastLookupAt: NOW }),
      word('orta', { lastLookupAt: NOW - 2 * DAY_MS }),
    ];
    assert.deepEqual(names(stackOf(rows).own), [
      ['yeni', 'new'],
      ['orta', 'new'],
      ['eski', 'new'],
    ]);
  });

  it('are one word, also when it was looked up in two languages of meaning', () => {
    const german = word('durak', { id: 'other', glossLang: 'de', gloss: 'Haltestelle' });
    const stack = stackOf([german, word('durak')]);
    assert.equal(countStack(stack).saved, 1);
    assert.deepEqual(
      stack.own.map(({ meaning }) => meaning.gloss?.text),
      ['durak in English'],
    );
  });

  it('are counted as saved and never asked without a meaning in the language of the learner', () => {
    const stack = stackOf([word('durak', { glossLang: 'de', gloss: 'Haltestelle' })]);
    assert.equal(stack.savedCount, 1);
    assert.deepEqual(stack.own, []);
  });

  it('do not hold a word that was put away', () => {
    const itemKey = wordKeyOf('durak');
    const hide: ReviewEvent = { kind: 'hide', id: 'h', itemKey, ref: itemKey, at: NOW, day: TODAY, deviceId: 'phone' };
    const card = cardOf(itemKey, TODAY - 9, [hide]);
    assert.notEqual(card.status, 'active');
    const stack = stackOf([word('durak')], [card]);
    assert.deepEqual(countStack(stack), { saved: 1, due: 0, practised: 0 });
  });
});

describe('the word list by topic', () => {
  it('has a count for each topic, in the order of the page', () => {
    const stack = stackOf([], [cardOf(listKey('bread'), TODAY - 9)]);
    assert.deepEqual(topicCounts(list, stack), [
      { topic: 'home', words: 1, practised: 0 },
      { topic: 'food', words: 2, practised: 1 },
    ]);
    assert.deepEqual(names(stack.met), [['ekmek', 'due']]);
  });

  it('counts a word that was looked up and practised under its own key', () => {
    const row = word('ekmek', { conceptId: 'bread' });
    const stack = stackOf([row], [cardOf(wordKeyOf('ekmek'), TODAY)]);
    assert.deepEqual(topicCounts(list, stack)[1], { topic: 'food', words: 2, practised: 1 });
    // It is a word of the learner, so it does not stand among the others once more.
    assert.deepEqual(stack.met, []);
    assert.deepEqual(countStack(stack), { saved: 1, due: 0, practised: 1 });
  });

  it('is empty while the word list is not on the device', () => {
    const none = content();
    assert.deepEqual(topicCounts(none.concepts, stackOf([], [], none)), []);
  });
});
