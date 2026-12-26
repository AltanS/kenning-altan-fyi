/** "Stop here", then Start: the plan of the day goes on where it stopped. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { LanguageContent } from '#app/components/practice/content/language-content';
import { learnerSetup } from '#app/components/practice/learner/learner-setup';
import { readPlan, type PlanPage } from '#app/components/practice/plan/read-plan';
import { endSession } from '#app/components/practice/session/end-session';
import { planToKeep } from '#app/components/practice/session/keep-plan';
import { answerEvent, markEvent } from '#app/components/practice/session/review-events';
import {
  currentEntry,
  openSession,
  sessionReducer,
  type SessionState,
} from '#app/components/practice/session/session-state';
import { startSession, type StartedSession } from '#app/components/practice/session/start-session';
import type { Entry } from '#app/components/practice/session/task';
import { parseKv } from '#app/lib/store/kv-values';
import type { Store } from '#app/lib/store/ports';
import { COURSE_FLOOR } from '#app/lib/page/learning';
import { DAY_MS } from '#app/lib/tutor/types';
import { answer } from '../tutor/events';
import { content, gap, language, NOW, pack, plannerFor, storeWith, TODAY, unit, word, wordKeyOf } from './helpers';

const LEMMAS = ['durak', 'kitap', 'pencere', 'okul', 'ev'];

/** Five words that are due, one new word, and a course whose first unit is new. */
async function learnerStore(): Promise<Store> {
  const store = await storeWith({ source: 'course', words: [...LEMMAS, 'yeni'].map((lemma) => word(lemma)) });
  for (const lemma of LEMMAS)
    await store.reviews.append(answer({ id: lemma, itemKey: wordKeyOf(lemma), day: TODAY - 4 }));
  return store;
}

interface OpenPage {
  started: StartedSession;
  state: SessionState;
}

/** Everything is new but the store, as after a reload. */
async function openPage(store: Store, from: LanguageContent = content(), now = NOW): Promise<OpenPage> {
  const [profiles, items] = await Promise.all([store.rows.profile.list(), store.rows.items.list()]);
  const setup = learnerSetup({ profiles, items, uiLanguage: 'en' });
  const started = await startSession({
    store,
    planner: plannerFor(store, from),
    content: from,
    setup,
    request: { kind: 'plan', isShort: false },
    clock: { now, isConfirmed: true },
  });
  return { started, state: openSession(started) };
}

async function planPage(store: Store): Promise<PlanPage> {
  return readPlan(store, { planner: plannerFor(store), content: content(), profile: null, glossLang: 'en', now: NOW });
}

const hasAnswer = ({ task }: Entry): boolean => task.kind !== 'meet' && task.kind !== 'rule';

/** What the hook of the page does for one line: the answer first, then the line, then the place in the plan. */
async function solve(
  store: Store,
  { started, state }: OpenPage,
  { isMiss = false, goesOn = true }: { isMiss?: boolean; goesOn?: boolean } = {},
): Promise<OpenPage> {
  const entry = currentEntry(state);
  assert.ok(entry !== null && started.place !== null);
  if (hasAnswer(entry)) {
    const verdict = isMiss ? ({ kind: 'miss', errorTag: null } as const) : ({ kind: 'correct', slip: null } as const);
    const place = { day: started.day, deviceId: 'phone', now: NOW };
    await store.reviews.append(answerEvent({ entry, verdict, isHinted: false, self: null, askedAt: NOW }, place));
  }
  const next = goesOn ? sessionReducer(state, { type: 'advance', line: null, comesBack: isMiss }) : state;
  if (goesOn) await store.kv.set('startedPlan', planToKeep(next, started.place));
  return { started, state: next };
}

async function solveMany(store: Store, page: OpenPage, count: number): Promise<OpenPage> {
  let at = page;
  for (let line = 0; line < count; line += 1) at = await solve(store, at);
  return at;
}

const nameOf = ({ step, isRepeat }: Entry): string => `${JSON.stringify(step)} ${isRepeat}`;
const names = (queue: readonly Entry[]): string[] => queue.map(nameOf);
const left = ({ state }: OpenPage): string[] => names(state.queue.slice(state.index));

describe('a session that was stopped', () => {
  it('goes on with the same lines in the same order, wherever it stopped', async () => {
    const { queue } = (await openPage(await learnerStore())).started;
    assert.ok(queue.some((entry) => !hasAnswer(entry)) && queue.some(hasAnswer) && queue.length >= 8);
    for (let count = 1; count < queue.length; count += 1) {
      const store = await learnerStore();
      await solveMany(store, await openPage(store), count);
      const again = await openPage(store);
      assert.deepEqual(names(again.started.queue), names(queue).slice(count), `stopped after ${count}`);
      assert.equal(again.started.place?.done, count);
    }
  });

  it('goes on again after a second stop', async () => {
    const store = await learnerStore();
    const first = await solveMany(store, await openPage(store), 2);
    const second = await solveMany(store, await openPage(store), 3);
    const third = await openPage(store);
    assert.deepEqual(left(third), left(first).slice(3));
    assert.deepEqual(left(third), left(second));
    assert.equal(third.started.place?.done, 5);
  });

  it('brings a miss back at the end, as the second try that it is', async () => {
    const store = await learnerStore();
    let page = await openPage(store);
    while (!hasAnswer(page.state.queue[page.state.index] ?? assert.fail('no line with an answer')))
      page = await solve(store, page);
    const missed = currentEntry(page.state);
    page = await solve(store, page, { isMiss: true });
    const again = await openPage(store);
    assert.deepEqual(left(again), left(page));
    const last = again.started.queue.at(-1);
    assert.equal(last?.isRepeat, true);
    assert.equal(last?.step?.itemKey, missed?.step?.itemKey);
  });

  it('does not ask an answer again whose verdict was still open', async () => {
    const store = await learnerStore();
    let page = await openPage(store);
    while (!hasAnswer(page.state.queue[page.state.index] ?? assert.fail('no line with an answer')))
      page = await solve(store, page);
    page = await solve(store, page);
    await solve(store, page, { goesOn: false });
    assert.deepEqual(left(await openPage(store)), left(page).slice(1));
  });

  it('asks a slip again that was taken back', async () => {
    const store = await learnerStore();
    const page = await solveMany(store, await openPage(store), 1);
    const entry = page.state.queue.slice(1).find(hasAnswer);
    const itemKey = entry?.step?.kind === 'rule' ? '' : (entry?.step?.itemKey ?? '');
    const place = { day: TODAY, deviceId: 'phone', now: NOW };
    await store.reviews.append(
      answer({
        id: 'slip',
        itemKey,
        day: TODAY,
        exerciseId: entry?.step?.kind === 'exercise' ? entry.step.exerciseId : null,
      }),
    );
    assert.equal((await openPage(store)).started.queue.length, left(page).length - 1);
    await store.reviews.append(markEvent({ kind: 'void', itemKey, ref: 'slip' }, place));
    assert.deepEqual(left(await openPage(store)), left(page));
  });
});

describe('the page of the day after a stop', () => {
  it('shows what is left, and offers no second plan beside it', async () => {
    const store = await learnerStore();
    const stopped = await solveMany(store, await openPage(store), 4);
    const { today } = await planPage(store);
    assert.equal(today.full.steps.length, left(stopped).length);
    assert.equal(today.short, null);
    assert.equal(today.card.state, 'started');
  });

  it('has "A few more" as a new plan once the first one is through', async () => {
    const store = await learnerStore();
    const page = await openPage(store);
    const end = await solveMany(store, page, page.started.queue.length);
    assert.equal(currentEntry(end.state), null);
    const facts = await endSession({
      store,
      planner: plannerFor(store),
      content: content(),
      glossLang: 'en',
      day: TODAY,
      countsForDay: true,
      before: page.started.cards,
      itemKeys: [],
      now: NOW,
    });
    const more = await openPage(store);
    assert.equal(facts.hasMore, more.started.queue.length > 0);
    assert.equal(more.started.place?.done, 0);
  });
});

describe('a started plan that does not fit any more', () => {
  const fresh = async (store: Store, from?: LanguageContent, now?: number) => {
    const { started } = await openPage(store, from, now);
    assert.equal(started.place?.done, 0, 'the day is planned new');
    return started;
  };
  const stoppedStore = async (): Promise<Store> => {
    const store = await learnerStore();
    await solveMany(store, await openPage(store), 3);
    return store;
  };

  it('is dropped on another day', async () => {
    const { queue } = await fresh(await stoppedStore(), content(), NOW + DAY_MS);
    assert.ok(queue.length > 0);
  });

  it('is dropped without an error when the course does not have one of its exercises any more', async () => {
    const store = await stoppedStore();
    const kept = await store.kv.get('startedPlan');
    const gone = kept?.rest.flatMap(({ step }) => (step.kind === 'exercise' ? [step.exerciseId] : []))[0];
    assert.ok(gone !== undefined);
    const units = Array.from({ length: COURSE_FLOOR.units }, (_, index) => {
      const { items } = unit(index + 1);
      return unit(index + 1, { items: items.map((item) => (item.id === gone ? gap(`${gone}b`) : item)) });
    });
    const { queue } = await fresh(store, content({ course: { state: 'ready', pack: pack(units) } }));
    const asked = queue.flatMap(({ step }) => (step?.kind === 'exercise' ? [step.exerciseId] : []));
    assert.ok(asked.length > 0 && !asked.includes(gone));
  });

  it('is dropped when the learner wants another plan', async () => {
    const store = await stoppedStore();
    await store.rows.profile.put({ ...language('course'), size: 'short' });
    await fresh(store);
  });

  it('only loses the line of a word that is gone', async () => {
    const store = await learnerStore();
    const page = await solveMany(store, await openPage(store), 1);
    const lemma = LEMMAS.find((one) => left(page).some((name) => name.includes(`:${one}:`)));
    assert.ok(lemma !== undefined);
    await store.rows.items.remove(word(lemma).id);
    assert.deepEqual(
      left(await openPage(store)),
      left(page).filter((name) => !name.includes(`:${lemma}:`)),
    );
  });

  it('counts as none when it cannot be read', () => {
    assert.equal(parseKv('startedPlan', { day: TODAY, rest: 'all of it' }) ?? null, null);
  });
});
