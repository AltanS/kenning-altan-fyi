import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { LearnerItem } from '#app/lib/store/ports';
import { gapFromContext } from '#app/lib/tutor/own-words/context-gap';
import { isPractisable, recallItems } from '#app/lib/tutor/own-words/recall-items';
import { foldCard } from '#app/lib/tutor/schedule/fold';
import type { Card } from '#app/lib/tutor/types';
import { answer } from './events';

const row: LearnerItem = {
  id: 'i:tr:de:kapıcı',
  lang: 'tr',
  lemma: 'kapıcı',
  glossLang: 'de',
  gloss: 'Hausmeister',
  glossSource: 'guess',
  conceptId: null,
  source: 'looked-up',
  entryId: null,
  context: null,
  contextGloss: null,
  contextForm: null,
  addedAt: 0,
  lookups: 1,
  lastLookupAt: 0,
};

/** A card of `itemKey` after `goods` good answers, each on its due day. */
function reviewed(itemKey: string, goods: number): Card {
  const events = [];
  let day = 20_000;
  let card: Card | null = null;
  for (let index = 0; index < goods; index += 1) {
    events.push(answer({ id: `${index}`, itemKey, day }));
    card = foldCard(itemKey, events);
    day = card?.dueDay ?? day;
  }
  assert.ok(card);
  return card;
}

const items = (input: { row?: LearnerItem; cards?: Card[] }) =>
  recallItems({ row: input.row ?? row, facts: null, cardOf: (itemKey) => input.cards?.find((card) => card.itemKey === itemKey) ?? null });

describe('own words', () => {
  it('starts with one flip card, keyed by the word', () => {
    const [first, ...rest] = items({});
    assert.deepEqual([first?.itemKey, first?.mode, first?.isMachineGuess, rest.length], ['w:tr:kapıcı:de:r', 'flip', true, 0]);
  });

  it('adds production when recognition is stable', () => {
    assert.equal(items({ cards: [reviewed('w:tr:kapıcı:de:r', 1)] }).length, 1);
    const stable = items({ cards: [reviewed('w:tr:kapıcı:de:r', 3)] });
    assert.deepEqual(stable.map((item) => [item.itemKey, item.mode]), [['w:tr:kapıcı:de:r', 'flip'], ['w:tr:kapıcı:de:p', 'typed']]);
  });

  it('uses the concept key, unless the word already has its own history', () => {
    const listed = { ...row, conceptId: 'person.caretaker' };
    assert.equal(items({ row: listed })[0]?.itemKey, 'c:person.caretaker:tr:r');
    assert.equal(items({ row: listed, cards: [reviewed('w:tr:kapıcı:de:r', 1)] })[0]?.itemKey, 'w:tr:kapıcı:de:r');
  });

  it('never asks to produce a word without a meaning', () => {
    assert.equal(items({ row: { ...row, gloss: '' }, cards: [reviewed('w:tr:kapıcı:de:r', 3)] }).length, 1);
  });

  it('schedules short texts only', () => {
    assert.ok(isPractisable('zu Hause'));
    assert.ok(!isPractisable('Ich möchte heute gern einen sehr starken Kaffee trinken'));
    assert.deepEqual(items({ row: { ...row, lemma: 'bu çok uzun bir cümle ve artık bir kelime değil' } }), []);
  });
});

describe('gap from the sentence', () => {
  const opened = { ...row, lemma: 'domates', context: 'İki kilo domates alıyorum.', contextGloss: 'Ich kaufe zwei Kilo Tomaten.', contextForm: 'domates' };

  it('cuts the word, shows the first letter and stays open', () => {
    const gap = gapFromContext(opened);
    assert.deepEqual([gap?.sentence, gap?.cue, gap?.accepted, gap?.open], ['İki kilo ___ alıyorum.', 'd', ['domates'], true]);
    assert.deepEqual(gap?.gloss, { de: 'Ich kaufe zwei Kilo Tomaten.' });
  });

  it('takes the form as it stands in the sentence', () => {
    const gap = gapFromContext({ ...opened, lemma: 'durak', context: 'Durağa gel.', contextForm: 'durağa' });
    assert.deepEqual([gap?.sentence, gap?.accepted], ['___ gel.', ['Durağa']]);
  });

  it('is a recall card when the form is unknown, absent, twice there, or the sentence is long', () => {
    const cases = [
      { contextForm: null },
      { context: null },
      { context: 'Elma alıyorum.' },
      { context: 'domates, domates' },
      { context: `domates ${'çok '.repeat(14)}` },
    ];
    for (const change of cases) assert.equal(gapFromContext({ ...opened, ...change }), null, JSON.stringify(change));
    assert.equal(items({ row: { ...opened, contextForm: null } })[0]?.gap, null);
  });
});
