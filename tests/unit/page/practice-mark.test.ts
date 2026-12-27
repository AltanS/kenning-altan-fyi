/** When a word comes back. The real planner answers, so the text under a word and in Saved is what practice does. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { isDeepStrictEqual } from 'node:util';

import type { LearnerWord } from '#app/lib/page/learner-word';
import { leaveOut, practiceStates, readPractice, takeBack, type PracticeState } from '#app/lib/page/practice-mark';
import { learnWord, toggleStar } from '#app/lib/page/record';
import type { Store } from '#app/lib/store/ports';
import { createPlanner, type Planner } from '#app/lib/tutor/today/create-planner';
import { passRef } from '#app/lib/tutor/today/day-facts';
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
const TODAY: PracticeState = { state: 'in', inDays: 0 };
const TOMORROW: PracticeState = { state: 'in', inDays: 1 };

const lookUp = (store: Store, lemma: string, now: number, lang?: LearnerWord['lang']) =>
  learnWord(store, { word: word(lemma, lang), source: 'looked-up', entryId: null, context: null, now });

const plannerOf = (store: Store): Planner =>
  createPlanner({
    store,
    buildTime: 0,
    course: async () => null,
    topicWords: async () => [],
    lemmaOf: async () => null,
    bankSentences: async () => [],
  });

/** What every screen says about every word, by its lemma. */
async function statesOf(store: Store, now: number): Promise<Record<string, PracticeState | undefined>> {
  const rows = await store.rows.items.list();
  const { planToday } = plannerOf(store);
  const states = await practiceStates({ rows, cards: await readPractice(store, rows), planToday, now });
  return Object.fromEntries(rows.map((row) => [row.lemma, states.get(row.id)]));
}

/** "Stop here" once the new words were shown: each has its mark, and the first question about each is left. */
async function stopAfterMeeting(store: Store, lemmas: readonly string[], at: number): Promise<void> {
  for (const lemma of lemmas) {
    const itemKey = wordKey({ lang: 'tr', lemma, glossLang: 'en', direction: 'r' });
    await store.reviews.append({ kind: 'void', id: `met ${lemma}`, ref: passRef('meet-word'), itemKey, at, day: learningDay(at), deviceId: 'd' });
  }
}

async function answer(store: Store, lemma: string, at: number, rating: 'good' | 'again' = 'good'): Promise<void> {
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
    rating,
    verdict: 'not-checked',
    hintUsed: false,
    retry: false,
    ms: 1000,
  });
}

/** Learns words that are all due on one day, and gives the day before that one. */
async function dueInOneGo(store: Store, count: number): Promise<number> {
  for (let index = 0; index < count; index += 1) {
    await lookUp(store, `sonra${index}`, MONDAY - DAY);
    await answer(store, `sonra${index}`, MONDAY);
  }
  const [card] = await store.cards.getMany([wordKey({ lang: 'tr', lemma: 'sonra0', glossLang: 'en', direction: 'r' })]);
  assert.ok(card);
  return MONDAY + (card.dueDay - learningDay(MONDAY) - 1) * DAY;
}

describe('a word without a card', () => {
  it('is in the practice of today a minute after it was looked up, because the plan of today holds it', async () => {
    const store = pageStore({ now: MONDAY });
    await lookUp(store, 'su', MONDAY);
    assert.deepEqual(await statesOf(store, MONDAY), { su: TODAY });
  });

  it('is in the practice of today exactly when Practice counts it', async () => {
    const store = pageStore({ now: MONDAY });
    for (const [index, lemma] of ['bir', 'iki', 'üç', 'dört', 'beş'].entries())
      await lookUp(store, lemma, MONDAY + index);
    const { full } = await plannerOf(store).planToday(MONDAY + HOUR);
    const counted = full.steps.filter((step) => step.kind === 'meet-word').length;
    const said = Object.values(await statesOf(store, MONDAY + HOUR)).filter((state) => isDeepStrictEqual(state, TODAY));
    assert.ok(counted > 0);
    assert.equal(said.length, counted);
  });

  it('comes back tomorrow when the day is done, also when "A few more" would hold it', async () => {
    const now = MONDAY + DAY;
    const store = pageStore({ now });
    await lookUp(store, 'su', MONDAY);
    await answer(store, 'su', now);
    await lookUp(store, 'yol', now + HOUR);
    const { card, full } = await plannerOf(store).planToday(now + HOUR);
    assert.equal(card.state, 'done');
    assert.ok(full.steps.some((step) => step.kind === 'meet-word'));
    assert.deepEqual((await statesOf(store, now + HOUR)).yol, TOMORROW);
  });

  it('waits when the day has no room for it, and within a day the word that came first stays first', async () => {
    const store = pageStore({ now: MONDAY });
    for (const [index, lemma] of ['bir', 'iki', 'üç', 'dört', 'beş'].entries())
      await lookUp(store, lemma, MONDAY + index);
    assert.deepEqual(await statesOf(store, MONDAY + HOUR), {
      bir: TODAY,
      iki: TODAY,
      üç: TODAY,
      dört: { state: 'waiting' },
      beş: { state: 'waiting' },
    });
  });

  it('gives way to the words of a newer day', async () => {
    const now = MONDAY + DAY;
    const store = pageStore({ now });
    for (const [index, lemma] of ['bir', 'iki', 'üç'].entries()) await lookUp(store, lemma, MONDAY + index);
    for (const [index, lemma] of ['dört', 'beş'].entries()) await lookUp(store, lemma, now + index);
    const states = await statesOf(store, now + HOUR);
    assert.deepEqual([states.dört, states.beş, states.bir], [TODAY, TODAY, TODAY]);
    assert.deepEqual([states.iki, states.üç], [{ state: 'waiting' }, { state: 'waiting' }]);
  });

  it('keeps its place when it is looked up again the same day, also after the practice has begun', async () => {
    const store = pageStore({ now: MONDAY });
    for (const [index, lemma] of ['bir', 'iki', 'üç', 'dört'].entries()) await lookUp(store, lemma, MONDAY + index);
    await lookUp(store, 'üç', MONDAY + HOUR);
    assert.deepEqual((await statesOf(store, MONDAY + HOUR)).üç, TODAY);
    await stopAfterMeeting(store, ['bir'], MONDAY + 2 * HOUR);
    await lookUp(store, 'iki', MONDAY + 3 * HOUR);
    const states = await statesOf(store, MONDAY + 3 * HOUR);
    assert.deepEqual([states.bir, states.iki, states.üç, states.dört], [TODAY, TODAY, TODAY, { state: 'waiting' }]);
  });

  it('of an earlier day keeps its place when it is looked up again after the practice has begun', async () => {
    const now = MONDAY + DAY;
    const store = pageStore({ now });
    for (const [index, lemma] of ['bir', 'iki', 'üç', 'dört'].entries()) await lookUp(store, lemma, MONDAY + index);
    await stopAfterMeeting(store, ['bir'], now);
    for (const lemma of ['iki', 'dört']) await lookUp(store, lemma, now + HOUR);
    const states = await statesOf(store, now + HOUR);
    assert.deepEqual([states.bir, states.iki, states.üç], [TODAY, TODAY, TODAY]);
    // A second lookup takes its turn with the next plan, not in the middle of the one that runs.
    assert.deepEqual(states.dört, TOMORROW);
  });

  it('goes to the front with a second lookup on another day', async () => {
    const now = MONDAY + DAY;
    const store = pageStore({ now });
    for (const [index, lemma] of ['bir', 'iki', 'üç', 'dört'].entries()) await lookUp(store, lemma, MONDAY + index);
    await lookUp(store, 'dört', now);
    const states = await statesOf(store, now);
    assert.deepEqual([states.dört, states.üç], [TODAY, { state: 'waiting' }]);
  });

  it('goes to the front with a star', async () => {
    const store = pageStore({ now: MONDAY });
    for (const [index, lemma] of ['bir', 'iki', 'üç', 'dört'].entries()) await lookUp(store, lemma, MONDAY + index);
    await toggleStar(store, { word: word('dört'), entryId: null, context: null, now: MONDAY + HOUR });
    const states = await statesOf(store, MONDAY + HOUR);
    assert.deepEqual(states.dört, TODAY);
    assert.deepEqual(states.üç, { state: 'waiting' });
  });

  it('comes back today when it is from an earlier day and the plan of today holds it', async () => {
    const store = pageStore({ now: MONDAY + DAY });
    await lookUp(store, 'su', MONDAY);
    assert.deepEqual(await statesOf(store, MONDAY + DAY), { su: { state: 'in', inDays: 0 } });
  });

  it('comes back today when a session of today has shown it and was stopped, and a later word comes tomorrow', async () => {
    const now = MONDAY + DAY;
    const store = pageStore({ now });
    await lookUp(store, 'su', MONDAY);
    await lookUp(store, 'yol', now);
    await stopAfterMeeting(store, ['su', 'yol'], now + 1000);
    await lookUp(store, 'ev', now + HOUR);
    assert.deepEqual(await statesOf(store, now + HOUR), {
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

  it('is in the practice of today only as far as the plan has room for what is due', async () => {
    const store = pageStore({ now: MONDAY });
    const lemmas = Array.from({ length: 20 }, (_, index) => `kelime${index}`);
    for (const lemma of lemmas) {
      await lookUp(store, lemma, MONDAY - DAY);
      await answer(store, lemma, MONDAY);
    }
    const now = MONDAY + 90 * DAY;
    const { full } = await plannerOf(store).planToday(now);
    const states = Object.values(await statesOf(store, now));
    assert.ok(full.steps.length > 0 && full.steps.length < lemmas.length);
    assert.equal(states.filter((state) => isDeepStrictEqual(state, TODAY)).length, full.steps.length);
  });

  it('comes back tomorrow only as far as the plan of tomorrow has room, once today asks nothing', async () => {
    const store = pageStore({ now: MONDAY });
    const eve = await dueInOneGo(store, 40);
    const { full } = await plannerOf(store).planToday(eve + DAY);
    const states = Object.values(await statesOf(store, eve));
    assert.ok(full.steps.length > 0 && full.steps.length < 40);
    assert.equal(states.filter((state) => isDeepStrictEqual(state, TOMORROW)).length, full.steps.length);
    assert.equal(states.filter((state) => state?.state === 'waiting').length, 40 - full.steps.length);
  });

  it('comes back tomorrow while today is open: the work of today takes no room from tomorrow', async () => {
    const store = pageStore({ now: MONDAY });
    const eve = await dueInOneGo(store, 12);
    // Missed yesterday, so they are asked today, and until then they go first in every plan.
    for (let index = 0; index < 12; index += 1) {
      await lookUp(store, `simdi${index}`, MONDAY - DAY);
      await answer(store, `simdi${index}`, eve - DAY, 'again');
    }
    const states = await statesOf(store, eve);
    for (let index = 0; index < 12; index += 1) {
      assert.deepEqual(states[`simdi${index}`], TODAY);
      assert.deepEqual(states[`sonra${index}`], TOMORROW);
    }
  });

  it('is out after "Leave it out", and back in the queue after taking it back', async () => {
    const store = pageStore({ now: MONDAY });
    const row = await lookUp(store, 'su', MONDAY);
    assert.ok(row);
    await leaveOut(store, row, MONDAY);
    assert.deepEqual(await statesOf(store, MONDAY), { su: { state: 'out' } });
    await takeBack(store, row, MONDAY + 1);
    assert.deepEqual(await statesOf(store, MONDAY + 1), { su: TODAY });
    assert.equal((await store.rows.items.list()).length, 1);
  });
});
