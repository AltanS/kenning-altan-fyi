import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { readStripFacts, stripOf, type StripInput } from '#app/lib/page/strip';
import { isSameValue } from '#app/lib/store/same-value';
import { learningDay, type DayState, type Today } from '#app/lib/tutor/types';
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
  it('says how much is ready', () => {
    assert.deepEqual(stripOf(ready), { steps: 6, minutes: 3 });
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

describe('what the strip is made of', () => {
  it('changes with the first answer about a new word, also when that answer is from another device', async () => {
    const store = pageStore({ now: MONDAY });
    const day = learningDay(MONDAY);
    const before = await readStripFacts(store, day);
    await store.reviews.append(answer({ id: 'a', itemKey: 'w:tr:su:en:r', day, deviceId: 'laptop' }));
    assert.equal(isSameValue(before, await readStripFacts(store, day)), false);
  });
});
