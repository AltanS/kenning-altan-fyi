/**
 * One account, two devices. What is done today follows from the answers, which travel, and not from what one
 * device has written down for itself.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { LanguageContent } from '#app/components/practice/content/language-content';
import { stripOf } from '#app/lib/page/strip';
import type { LanguageProfile, LearnerItem, Store } from '#app/lib/store/ports';
import { BUDGET } from '#app/lib/tutor/plan/budget';
import { foldCard, liveEvents } from '#app/lib/tutor/schedule/fold';
import { DAY_MS, skillKey, type Today } from '#app/lib/tutor/types';
import { FakeServer } from '../sync/fake-server';
import { ME, newPhone, type Phone } from '../sync/phone';
import { answer } from '../tutor/events';
import type { SessionRequest } from '#app/components/practice/session/start-session';
import { language, NOW, person, TODAY, word, wordKeyOf } from './helpers';
import { realContent } from './real-content';
import { finish, left, openPage, planPage, solveMany, type OpenPage } from './session-driver';

const MINUTE = 60_000;
const DUE = ['durak', 'kitap', 'pencere', 'okul', 'ev'];

interface Pair {
  a: Phone;
  b: Phone;
}

async function syncAll({ a, b }: Pair): Promise<void> {
  for (const device of [a, b, a]) await device.sync();
}

/** A new account on two devices, which hold the same rows and answers. */
async function twoDevices(fill: (store: Store) => Promise<void> = (store) => fillLearner(store)): Promise<Pair> {
  const server = new FakeServer();
  const pair = { a: await newPhone(server, ME, { fold: foldCard }), b: await newPhone(server, ME, { fold: foldCard }) };
  await fill(pair.a.store);
  await syncAll(pair);
  return pair;
}

interface Fill {
  source?: LanguageProfile['source'];
  due?: readonly string[];
  fresh?: readonly string[];
}

/** Words that are due, and new words, which a course with a new rule puts off to another day. */
async function fillLearner(
  store: Store,
  { source = 'course', due = DUE, fresh = ['yeni', 'eski', 'büyük'] }: Fill = {},
): Promise<void> {
  await store.rows.profile.put(person);
  await store.rows.profile.put(language(source));
  for (const lemma of [...due, ...fresh]) await store.rows.items.put(word(lemma));
  for (const lemma of due) await store.reviews.append(answer({ id: lemma, itemKey: wordKeyOf(lemma), day: TODAY - 4 }));
}

/** What both the page of the day and the line on the translate page say. */
async function dayOn({ store }: Phone, options: { from?: LanguageContent; now?: number } = {}) {
  const { today } = await planPage(store, options);
  const items = (await store.rows.items.list()).map((item) => ({ addedAt: item.addedAt }));
  const strip = stripOf({ today, isOff: false, hiddenDay: null, items, now: options.now ?? NOW });
  return { state: today.card.state, steps: keysOf(today), strip: strip === null ? null : keysOf(strip) };
}

const keysOf = ({ full }: Today): string[] => full.steps.map((step) => JSON.stringify(step));
/** Lines that leave an answer behind: from the others no other device can tell that they were read. */
const asked = (lines: readonly string[]): string[] =>
  lines.filter((line) => !line.includes('"meet-word"') && !line.includes('"rule"')).toSorted();
const plain = (lines: readonly string[]): string[] => lines.map((line) => line.replace(/ (true|false)$/u, ''));

async function assertDone({ a, b }: Pair, options: { from?: LanguageContent; now?: number } = {}): Promise<void> {
  for (const device of [a, b]) {
    const { state, strip } = await dayOn(device, options);
    assert.deepEqual({ state, strip }, { state: 'done', strip: null }, device === a ? 'device A' : 'device B');
  }
}

async function answersToday({ store }: Phone): Promise<number> {
  const events = liveEvents(await store.reviews.since(NOW - DAY_MS));
  return events.filter((event) => event.kind === 'answer' && event.day === TODAY).length;
}

describe('a day that was finished on device A', () => {
  it('is done on B, which opens Practice after that', async () => {
    const pair = await twoDevices();
    await finish(pair.a.store, await openPage(pair.a.store));
    await syncAll(pair);
    await assertDone(pair);
    assert.deepEqual((await dayOn(pair.b)).steps, (await dayOn(pair.a)).steps, 'the same "A few more"');
  });

  it('is done on B, which had started before the answers came', async () => {
    const pair = await twoDevices();
    await solveMany(pair.b.store, await openPage(pair.b.store), 1);
    await finish(pair.a.store, await openPage(pair.a.store));
    await syncAll(pair);
    await assertDone(pair);
  });

  it('stays done on both when another unit is practised by hand after the plan', async () => {
    const pair = await twoDevices((store) => fillLearner(store, { due: ['durak'] }));
    const { store } = pair.a;
    await finish(store, await openPage(store));
    await finish(store, await openPage(store, { request: { kind: 'unit', unitId: 'tr.a1.05' } }));
    await syncAll(pair);
    await assertDone(pair);
  });

  it('counts a unit that was begun by hand as the new one of the day', async () => {
    const pair = await twoDevices((store) => fillLearner(store, { due: ['durak'] }));
    const { store } = pair.a;
    await finish(store, await openPage(store, { request: { kind: 'unit', unitId: 'tr.a1.05' } }));
    await syncAll(pair);
    const onB = await dayOn(pair.b);
    assert.deepEqual(onB, await dayOn(pair.a));
    assert.deepEqual(asked(onB.steps), [JSON.stringify({ kind: 'review-word', itemKey: wordKeyOf('durak') })]);
  });

  it('stays done on B when "A few more" is stopped there, and goes on at the same line', async () => {
    const pair = await twoDevices((store) =>
      fillLearner(store, { due: Array.from({ length: BUDGET.normal * 2 }, (_, index) => `kelime${index}`) }),
    );
    await finish(pair.a.store, await openPage(pair.a.store));
    await syncAll(pair);
    const stopped = await solveMany(pair.b.store, await openPage(pair.b.store), 2);
    assert.ok(left(stopped).length > 0);
    assert.deepEqual(left(await openPage(pair.b.store)), left(stopped));
    await syncAll(pair);
    await assertDone(pair);
  });

  it('is done on B when more is due than one day holds', async () => {
    const many = Array.from({ length: BUDGET.normal * 2 }, (_, index) => `kelime${index}`);
    const pair = await twoDevices((store) => fillLearner(store, { due: many }));
    await finish(pair.a.store, await openPage(pair.a.store));
    await syncAll(pair);
    await assertDone(pair);
  });

  it('stays done when either device looks up a word afterwards', async () => {
    const pair = await twoDevices((store) => fillLearner(store, { source: 'own', fresh: ['yeni'] }));
    await finish(pair.a.store, await openPage(pair.a.store));
    const later = NOW + MINUTE;
    await pair.b.store.rows.items.put(word('sonra', { addedAt: later, lastLookupAt: later }));
    await syncAll(pair);
    await assertDone(pair, { now: later });
  });

  it('is not called done on B while a word is due that no plan has asked', async () => {
    const pair = await twoDevices();
    await solveMany(pair.b.store, await openPage(pair.b.store), 1);
    await finish(pair.a.store, await openPage(pair.a.store));
    await pair.a.store.rows.items.put(word('üçüncü'));
    await pair.a.store.reviews.append(answer({ id: 'third', itemKey: wordKeyOf('üçüncü'), day: TODAY - 9 }));
    await syncAll(pair);
    for (const device of [pair.a, pair.b]) {
      const { state, steps } = await dayOn(device);
      assert.deepEqual([state, asked(steps)], ['started', [JSON.stringify({ kind: 'review-word', itemKey: wordKeyOf('üçüncü') })]]);
    }
  });

  it('is a new day tomorrow, on both', async () => {
    const pair = await twoDevices();
    await finish(pair.a.store, await openPage(pair.a.store));
    await syncAll(pair);
    const [a, b] = [await dayOn(pair.a, { now: NOW + 3 * DAY_MS }), await dayOn(pair.b, { now: NOW + 3 * DAY_MS })];
    assert.equal(b.state, 'ready');
    assert.deepEqual(a, b);
  });
});

/** The walk that found it: two words of the learner's own, then the first unit by hand, and nothing before today. */
describe('a first day with the real German course', () => {
  const from = realContent('de');
  const german = (lemma: string, more: Partial<LearnerItem> = {}): LearnerItem => ({
    ...word(lemma, { addedAt: NOW - MINUTE, lastLookupAt: NOW - MINUTE, ...more }),
    id: `de:${lemma}`,
    lang: 'de',
  });
  const fill = async (store: Store): Promise<void> => {
    await store.rows.items.put(german('Schlüssel'));
    await store.rows.items.put(german('suchen'));
  };
  /** The clock of the device goes on with the walk. */
  const walk = async (device: Phone, minute: number, request?: SessionRequest): Promise<void> => {
    const now = NOW + minute * MINUTE;
    device.time.now = now;
    await finish(device.store, await openPage(device.store, { from, now, request }), { from, now });
  };
  const unit: SessionRequest = { kind: 'unit', unitId: 'de.a1.01' };

  it('is done on B after the plan and a unit on A, in either order', async () => {
    for (const isUnitFirst of [false, true]) {
      const pair = await twoDevices(fill);
      await walk(pair.a, 1, isUnitFirst ? unit : undefined);
      await walk(pair.a, 2, isUnitFirst ? undefined : unit);
      await syncAll(pair);
      await assertDone(pair, { from, now: NOW + 3 * MINUTE });
    }
  });
});

describe('a session that was stopped on device A', () => {
  it('is not done on B, which asks for the rest and for nothing again, wherever it stopped', async () => {
    for (const source of ['own', 'course'] as const) {
      const fill = (store: Store): Promise<void> => fillLearner(store, { source });
      const { a: fresh } = await twoDevices(fill);
      const whole = plain(left(await openPage(fresh.store)));
      assert.ok(whole.length >= 10 && whole.some((line) => line.includes(source === 'own' ? 'first-recall' : 'rule')));
      for (let count = 1; count < whole.length; count += 1) {
        const pair = await twoDevices(fill);
        const stopped = await solveMany(pair.a.store, await openPage(pair.a.store), count);
        await syncAll(pair);
        const onB = await dayOn(pair.b);
        assert.deepEqual(asked(onB.steps), asked(plain(left(stopped))), `${source}, stopped after ${count}`);
        assert.deepEqual([onB.state, onB.strip], ['started', onB.steps]);
      }
    }
  });

  it('is done on B after the short plan of A, which offers the same "A few more"', async () => {
    const pair = await twoDevices();
    const whole = await openPage(pair.a.store);
    const short = await openPage(pair.a.store, { request: { kind: 'plan', isShort: true } });
    assert.ok(short.state.queue.length < whole.state.queue.length);
    await finish(pair.a.store, short);
    await syncAll(pair);
    await assertDone(pair);
    assert.deepEqual((await dayOn(pair.b)).steps, (await dayOn(pair.a)).steps);
  });

  it('takes its answers out of the plan that B has started, and B ends the day for both', async () => {
    const pair = await twoDevices();
    await solveMany(pair.b.store, await openPage(pair.b.store), 2);
    const onA = await solveMany(pair.a.store, await openPage(pair.a.store), 6);
    await syncAll(pair);
    const goesOn = await openPage(pair.b.store);
    assert.deepEqual(asked(plain(left(goesOn))), asked(plain(left(onA))));
    await finish(pair.b.store, goesOn);
    await syncAll(pair);
    await assertDone(pair);
  });
});

const byHand = (store: Store): Promise<OpenPage> => openPage(store, { request: { kind: 'unit', unitId: 'tr.a1.01' } });
const ofRule = (lines: readonly string[]): string[] =>
  lines.filter((line) => line.includes(skillKey('tr', 'tr.a1.01')));

const isExercise = ({ state }: OpenPage): boolean => state.queue[state.index]?.step?.kind === 'exercise';

describe('a rule that B has in its plan', () => {
  it('leaves the plan when A has practised it with other exercises', async () => {
    const pair = await twoDevices();
    await solveMany(pair.b.store, await openPage(pair.b.store), 1);
    assert.equal(ofRule((await dayOn(pair.b)).steps).length, 5);
    await finish(pair.a.store, await byHand(pair.a.store));
    await syncAll(pair);
    const { state, steps } = await dayOn(pair.b);
    assert.deepEqual(ofRule(steps), []);
    assert.equal(state, 'started');
    assert.ok(steps.length > 0);
  });

  it('keeps as many exercises as A has left open', async () => {
    const pair = await twoDevices();
    await solveMany(pair.b.store, await openPage(pair.b.store), 1);
    // The card of the rule, and one exercise.
    await solveMany(pair.a.store, await byHand(pair.a.store), 2);
    await syncAll(pair);
    let page = await openPage(pair.b.store);
    assert.equal(ofRule(left(page)).length, 3, 'without the card, which was read');
    while (!isExercise(page)) page = await solveMany(pair.b.store, page, 1);
    await solveMany(pair.b.store, page, 1);
    assert.equal(ofRule(left(await openPage(pair.b.store))).length, 2, 'the answer of A does not count twice');
  });
});

describe('two devices without a network at the same time', () => {
  it('agree that the day is done when both went through it', async () => {
    const pair = await twoDevices();
    for (const { store } of [pair.a, pair.b]) await finish(store, await openPage(store));
    await syncAll(pair);
    await assertDone(pair);
    const cards = await Promise.all([pair.a, pair.b].map(({ store }) => store.cards.upcoming(0, TODAY + 400)));
    assert.deepEqual(cards[0], cards[1]);
  });

  it('agree also when each of them has a new word that the other does not know', async () => {
    const pair = await twoDevices();
    for (const [index, { store }] of [pair.a, pair.b].entries()) {
      await store.rows.items.put(word(`yalnız${index}`, { lookups: 3 }));
      await finish(store, await openPage(store));
    }
    await syncAll(pair);
    await assertDone(pair);
  });

  it('go on with the same rest when both were stopped, and nothing is asked again', async () => {
    const pair = await twoDevices();
    const whole = left(await openPage(pair.a.store));
    await solveMany(pair.a.store, await openPage(pair.a.store), 5);
    await solveMany(pair.b.store, await openPage(pair.b.store), 3);
    await syncAll(pair);
    const [onA, onB] = [await openPage(pair.a.store), await openPage(pair.b.store)];
    assert.deepEqual(asked(left(onB)), asked(left(onA)));
    await finish(pair.b.store, onB);
    await syncAll(pair);
    await assertDone(pair);
    const twice = asked(whole.slice(0, 3)).length;
    assert.equal(await answersToday(pair.a), asked(whole).length + twice, 'only what both had asked before the sync');
  });
});

describe('a second language', () => {
  it('is not done because the first one is', async () => {
    const pair = await twoDevices();
    await finish(pair.a.store, await openPage(pair.a.store));
    const spanish: LanguageProfile = { ...language('own'), id: 'es' };
    await pair.a.store.rows.profile.put(spanish);
    await pair.a.store.rows.items.put({ ...word('casa'), id: 'es:casa', lang: 'es' });
    await pair.a.store.rows.profile.put({ ...person, activeLang: 'es' });
    await syncAll(pair);
    const [a, b] = [await dayOn(pair.a), await dayOn(pair.b)];
    assert.equal(b.steps.length, 2);
    assert.deepEqual(a, b);
  });
});
