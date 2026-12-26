import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { I18nextProvider } from 'react-i18next';
import { MemoryRouter } from 'react-router';

import { StripRow } from '#app/components/page/practice-strip';
import { planHeadline } from '#app/components/practice/text/plan-headline';
import { readStripFacts, stripOf, type StripInput } from '#app/lib/page/strip';
import { isSameValue } from '#app/lib/store/same-value';
import { learningDay, type DayState, type Today } from '#app/lib/tutor/types';
import { copy, i18n } from '../practice/helpers';
import { answer } from '../tutor/events';
import { DAY, MONDAY, pageStore } from './fixtures';

const STEP = { kind: 'review-word', itemKey: 'k' } as const;
const NONE = { steps: 0, reasons: [], unitId: null };

function today(state: DayState, steps: number): Today {
  const step: Today['full']['steps'][number] = STEP;
  return {
    card: {
      day: 100,
      state,
      parts: { 'bring-back': NONE, new: NONE, make: NONE },
      minutes: 3,
      shortMinutes: null,
      courseOffer: null,
    },
    full: { mode: 'normal', steps: Array.from({ length: steps }, () => step), dueShown: steps, seconds: 180 },
    short: null,
    reasons: [],
  };
}

const ready: StripInput = {
  today: today('ready', 6),
  isOff: false,
  hiddenDay: null,
  items: [{ addedAt: MONDAY - DAY }],
  now: MONDAY,
};

describe('the practice strip', () => {
  it('speaks about the plan of today', () => {
    assert.equal(stripOf(ready), ready.today);
  });

  it('stays away when the reader said "Not today", and comes back on another day', () => {
    assert.equal(stripOf({ ...ready, hiddenDay: 100 }), null);
    assert.ok(stripOf({ ...ready, hiddenDay: 99 }));
  });

  it('stays away when Settings has it off, when there is nothing to do and when the day is done', () => {
    assert.equal(stripOf({ ...ready, isOff: true }), null);
    assert.equal(stripOf({ ...ready, today: today('ready', 0) }), null);
    assert.equal(stripOf({ ...ready, today: today('done', 2) }), null);
    assert.equal(stripOf({ ...ready, today: today('quiet', 2) }), null);
  });

  it('waits for the next day after the first words', () => {
    const first = { ...ready, today: today('first', 3) };
    assert.equal(stripOf({ ...first, items: [{ addedAt: MONDAY }] }), null);
    assert.ok(stripOf(first));
  });
});

/** Two new words, each met and asked, and a rule with three exercises: 8 steps. */
function planned(): Today {
  const words = ['w:tr:istasyon:en:r', 'w:tr:hesap:en:r'];
  const itemKey = 's:tr:tr.a1.01';
  const plan = today('ready', 0);
  const steps: Today['full']['steps'] = [
    ...words.map((word) => ({ kind: 'meet-word' as const, itemKey: word })),
    ...words.map((word) => ({ kind: 'first-recall' as const, itemKey: word })),
    { kind: 'rule', itemKey, form: 'full' },
    ...['a', 'b', 'c'].map((exerciseId) => ({ kind: 'exercise' as const, itemKey, exerciseId, why: 'new' as const })),
  ];
  return { ...plan, card: { ...plan.card, minutes: 4 }, full: { ...plan.full, steps } };
}

function rowText(lng: 'en' | 'de'): string {
  const row = createElement(StripRow, { today: planned(), onHide: () => undefined });
  const page = createElement(I18nextProvider, { i18n: i18n.cloneInstance({ lng }) }, row);
  return renderToStaticMarkup(createElement(MemoryRouter, null, page)).replace(/<[^>]+>/gu, ' ');
}

describe('the words of the strip', () => {
  it('count what a learner counts, and not the steps', () => {
    assert.match(rowText('en'), /2 words and 1 rule\s+about 4 minutes/u);
    assert.match(rowText('de'), /2 Wörter und 1 Regel\s+ungefähr 4 Minuten/u);
    for (const lng of ['en', 'de'] as const) assert.doesNotMatch(rowText(lng), /8/u);
  });

  it('are those of the headline of the plan', () => {
    for (const lng of ['en', 'de'] as const) {
      const { title, minutes } = planHeadline({ today: planned(), uiLanguage: lng, t: copy('practice', lng) });
      assert.ok(rowText(lng).includes(title) && rowText(lng).includes(minutes));
    }
  });
});

describe('what the strip is made of', () => {
  it('changes with the first answer about a new word, also when that answer is from another device', async () => {
    const store = pageStore({ now: MONDAY });
    const day = learningDay(MONDAY);
    const before = await readStripFacts(store, day);
    await store.reviews.append(answer({ id: 'a', itemKey: 'w:tr:su:en:r', day, deviceId: 'laptop' }));
    assert.equal(isSameValue(before, await readStripFacts(store, day)), false);
  });
});
