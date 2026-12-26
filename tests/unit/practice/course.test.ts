import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { checkClaim } from '#app/components/practice/course/check-claim';
import { ownWordRows, stemChange } from '#app/components/practice/course/own-words';
import { currentUnit, unitStates } from '#app/components/practice/course/unit-states';
import { langOfUnit } from '#app/components/practice/course/unit-lang';
import type { ListWord } from '#app/components/practice/content/language-content';
import { plain } from '#app/lib/lang';
import { foldCard } from '#app/lib/tutor/schedule/fold';
import { skillKey, type Card } from '#app/lib/tutor/types';
import { answer } from '../tutor/events';
import { language, NOW, TODAY, unit, word } from './helpers';

const units = [1, 2, 3, 4].map((n) => unit(n));

function practised(...numbers: number[]): Map<string, Card> {
  const cards = numbers.flatMap((n) => {
    const itemKey = skillKey('tr', unit(n).id);
    const events = [
      answer({ id: `a${n}`, itemKey, day: TODAY - 9 + n }),
      answer({ id: `b${n}`, itemKey, day: TODAY - 8 + n }),
    ];
    return foldCard(itemKey, events) ?? [];
  });
  return new Map(cards.map((card) => [card.itemKey, card]));
}

const statesOf = (input: Parameters<typeof unitStates>[0]) => unitStates(input).map((row) => row.state);

describe('the course list', () => {
  it('points at unit 1 before the learner starts', () => {
    const input = { units, cards: new Map<string, Card>(), profile: language('own') };
    assert.deepEqual(statesOf(input), ['start', 'later', 'later', 'later']);
    assert.equal(currentUnit(unitStates(input))?.n, 1);
  });

  it('shows what is in practice, where the learner is, and what comes next', () => {
    assert.deepEqual(statesOf({ units, cards: practised(1, 2), profile: language('course') }), [
      'practising',
      'practising',
      'now',
      'next',
    ]);
  });

  it('starts where the learner started', () => {
    const profile = { ...language('course'), startUnit: 'tr.a1.03' };
    assert.deepEqual(statesOf({ units, cards: new Map(), profile }), ['later', 'later', 'now', 'next']);
  });

  it('knows the language of a unit from its id', () => {
    assert.equal(langOfUnit('de.a1.08'), 'de');
    assert.equal(langOfUnit('xx.a1.08'), null);
  });
});

describe('what the page says about the checks', () => {
  it('claims only what holds for every unit', () => {
    const machine = unit(1, { checks: ['blind2', 'zemberek'] });
    const human = unit(2, { checks: ['blind2', 'zemberek', 'human'] });
    assert.equal(checkClaim([machine, human]), 'machineChecked');
    assert.equal(checkClaim([human]), 'humanRead');
    assert.equal(checkClaim([machine, unit(3)]), 'notRead');
    assert.equal(checkClaim([]), 'notRead');
  });
});

describe('the rule on own words', () => {
  const table = new Map<string, ListWord>([
    ['okul', { lemma: 'okul', forms: { 'dat.sg': 'okul|a|' } }],
    ['kitap', { lemma: 'kitap', forms: { 'dat.sg': 'kitab|a|' } }],
    ['burun', { lemma: 'burun', forms: { 'dat.sg': 'burn|a|' } }],
    ['ve', { lemma: 've', forms: {} }],
  ]);
  const content = {
    lang: 'tr',
    wordOf: (lemma: string) => table.get(lemma) ?? null,
    conceptOf: () => null,
    sensesOf: () => [],
  } as const;
  const setup = { glossLang: 'en' } as const;
  const dative = unit(5, { triggers: { slots: ['dat.sg'], words: [] } });

  it('uses the table of forms, newest first, and leaves out what has no such form', () => {
    const rows = [
      word('okul', { lastLookupAt: NOW - 3 }),
      word('kitap', { lastLookupAt: NOW - 1 }),
      word('ve'),
      word('yok'),
    ];
    assert.deepEqual(
      ownWordRows({ unit: dative, rows, content, setup }).map((row) => plain(row.form)),
      ['kitaba', 'okula'],
    );
  });

  it('shows a word once, also with two meanings', () => {
    const rows = [word('okul'), word('okul', { id: 'other', gloss: 'school building' })];
    assert.equal(ownWordRows({ unit: dative, rows, content, setup }).length, 1);
  });

  it('is empty for a rule that is not about a form', () => {
    assert.deepEqual(ownWordRows({ unit: unit(6), rows: [word('okul')], content, setup }), []);
  });

  it('names the letter that changes', () => {
    assert.equal(stemChange('okul', 'okul|a|'), null);
    assert.deepEqual(stemChange('kitap', 'kitab|a|'), { kind: 'letter', from: 'p', to: 'b' });
    assert.deepEqual(stemChange('burun', 'burn|a|'), { kind: 'inside' });
  });
});
