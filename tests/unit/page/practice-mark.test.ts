/** When a word comes back. The real planner answers, so the text under a word and in Saved is what practice does. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { LearnerWord } from '#app/lib/page/learner-word';
import { leaveOut, practiceStates, readPractice, takeBack, type PracticeState } from '#app/lib/page/practice-mark';
import { learnWord, toggleStar } from '#app/lib/page/record';
import type { Store } from '#app/lib/store/ports';
import { createPlanner } from '#app/lib/tutor/today/create-planner';
import { settingsOf } from '#app/lib/tutor/today/started-plan';
import { learningDay, wordKey } from '#app/lib/tutor/types';
import { DAY, HOUR, MONDAY, pageStore } from './fixtures';

const word = (lemma: string, lang: LearnerWord['lang'] = 'tr'): LearnerWord => ({
  lang,
  lemma,
  glossLang: 'en',
  gloss: `${lemma} in English`,
  glossSource: 'guess',
  conceptId: null,
});
const TOMORROW: PracticeState = { state: 'in', inDays: 1 };

const lookUp = (store: Store, lemma: string, now: number, lang?: LearnerWord['lang']) =>
  learnWord(store, { word: word(lemma, lang), source: 'looked-up', entryId: null, context: null, now });

/** What both screens say about every word, by its lemma. */
async function statesOf(store: Store, now: number): Promise<Record<string, PracticeState | undefined>> {
  const rows = await store.rows.items.list();
  const { planToday } = createPlanner({
    store,
    buildTime: 0,
    course: async () => null,
    topicWords: async () => [],
    lemmaOf: async () => null,
    bankSentences: async () => [],
  });
  const states = await practiceStates({ rows, cards: await readPractice(store, rows), planToday, now });
  return Object.fromEntries(rows.map((row) => [row.lemma, states.get(row.id)]));
}

/** "Stop here" once the new words were shown: what is left of the plan is the first question about each. */
async function stopAfterMeeting(store: Store, lemmas: readonly string[], at: number): Promise<void> {
  const rest = lemmas.map((lemma) => ({
    step: {
      kind: 'first-recall' as const,
      itemKey: wordKey({ lang: 'tr', lemma, glossLang: 'en', direction: 'r' }),
    },
    isRepeat: false,
    wordKey: null,
  }));
  const place = { day: learningDay(at), lang: 'tr', settings: settingsOf(null), mode: 'first' } as const;
  await store.kv.set('startedPlan', { ...place, done: lemmas.length, rest });
}

async function answer(store: Store, lemma: string, at: number): Promise<void> {
  const itemKey = wordKey({ lang: 'tr', lemma, glossLang: 'en', direction: 'r' });
  await store.reviews.append({
    kind: 'answer',
    id: `${lemma} ${at}`,
    itemKey,
    at,
    day: learningDay(at),
    deviceId: 'd',
    exercise: 'recall',
    exerciseId: null,
    rating: 'good',
    verdict: 'not-checked',
    hintUsed: false,
    retry: false,
    ms: 1000,
  });
}

describe('a word without a card', () => {
  it('comes back tomorrow when it was looked up a minute ago', async () => {
    const store = pageStore({ now: MONDAY });
    await lookUp(store, 'su', MONDAY);
    assert.deepEqual(await statesOf(store, MONDAY), { su: TOMORROW });
  });

  it('waits when the day has no room for it, and the newest words go first', async () => {
    const store = pageStore({ now: MONDAY });
    for (const [index, lemma] of ['bir', 'iki', 'üç', 'dört', 'beş'].entries())
      await lookUp(store, lemma, MONDAY + index);
    assert.deepEqual(await statesOf(store, MONDAY + HOUR), {
      bir: { state: 'waiting' },
      iki: { state: 'waiting' },
      üç: TOMORROW,
      dört: TOMORROW,
      beş: TOMORROW,
    });
  });

  it('goes to the front with a star', async () => {
    const store = pageStore({ now: MONDAY });
    for (const [index, lemma] of ['bir', 'iki', 'üç', 'dört'].entries()) await lookUp(store, lemma, MONDAY + index);
    await toggleStar(store, { word: word('bir'), entryId: null, context: null, now: MONDAY + HOUR });
    const states = await statesOf(store, MONDAY + HOUR);
    assert.deepEqual(states.bir, TOMORROW);
    assert.deepEqual(states.iki, { state: 'waiting' });
  });

  it('comes back today when it is from an earlier day and the plan of today holds it', async () => {
    const store = pageStore({ now: MONDAY + DAY });
    await lookUp(store, 'su', MONDAY);
    assert.deepEqual(await statesOf(store, MONDAY + DAY), { su: { state: 'in', inDays: 0 } });
  });

  it('is not promised for today when it is new, also when an older word is', async () => {
    const now = MONDAY + DAY;
    const store = pageStore({ now });
    await lookUp(store, 'su', MONDAY);
    await lookUp(store, 'yol', now);
    assert.deepEqual(await statesOf(store, now), { su: { state: 'in', inDays: 0 }, yol: TOMORROW });
  });

  it('comes back today when a session of today has shown it and was stopped, also when it was looked up today', async () => {
    const now = MONDAY + DAY;
    const store = pageStore({ now });
    await lookUp(store, 'su', MONDAY);
    await lookUp(store, 'yol', now);
    await lookUp(store, 'ev', now);
    await stopAfterMeeting(store, ['su', 'yol'], now);
    assert.deepEqual(await statesOf(store, now), {
      su: { state: 'in', inDays: 0 },
      yol: { state: 'in', inDays: 0 },
      ev: TOMORROW,
    });
  });

  it('waits while the reader learns another language', async () => {
    const store = pageStore({ now: MONDAY });
    await store.rows.profile.put({ id: 'me', kind: 'person', activeLang: 'tr', explainIn: 'en', lookupsIn: true });
    await lookUp(store, 'agua', MONDAY, 'es');
    assert.deepEqual(await statesOf(store, MONDAY), { agua: { state: 'waiting' } });
  });
});

describe('a word with a card', () => {
  it('comes back on the day of its card, and today when that day has passed', async () => {
    const store = pageStore({ now: MONDAY });
    await lookUp(store, 'su', MONDAY - DAY);
    await answer(store, 'su', MONDAY);
    const [card] = await store.cards.getMany([wordKey({ lang: 'tr', lemma: 'su', glossLang: 'en', direction: 'r' })]);
    assert.ok(card);
    const inDays = card.dueDay - learningDay(MONDAY);
    assert.ok(inDays > 0);
    assert.deepEqual(await statesOf(store, MONDAY), { su: { state: 'in', inDays } });
    assert.deepEqual(await statesOf(store, MONDAY + 90 * DAY), { su: { state: 'in', inDays: 0 } });
  });

  it('is out after "Leave it out", and back in the queue after taking it back', async () => {
    const store = pageStore({ now: MONDAY });
    const row = await lookUp(store, 'su', MONDAY);
    assert.ok(row);
    await leaveOut(store, row, MONDAY);
    assert.deepEqual(await statesOf(store, MONDAY), { su: { state: 'out' } });
    await takeBack(store, row, MONDAY + 1);
    assert.deepEqual(await statesOf(store, MONDAY + 1), { su: TOMORROW });
    assert.equal((await store.rows.items.list()).length, 1);
  });
});
