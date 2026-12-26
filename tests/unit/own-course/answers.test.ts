/**
 * What happens to the answers of a learner when a course changes under them: the plan asks only what is there,
 * and the log forgets nothing.
 */
import { beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';

import type { OwnCourse } from '#app/lib/own-course/format';
import { createShelf, type Shelf } from '#app/lib/own-course/shelf';
import { ownUnitId } from '#app/lib/own-course/to-unit';
import { createMemoryStore } from '#app/lib/store/memory';
import type { LanguageProfile, PersonProfile, Store } from '#app/lib/store/ports';
import { unitIdOfKey } from '#app/lib/tutor/plan/item-key';
import { foldCard } from '#app/lib/tutor/schedule/fold';
import { createPlanner } from '#app/lib/tutor/today/create-planner';
import { settingsOf } from '#app/lib/tutor/today/started-plan';
import { DAY_MS, learningDay, OWN_SENTENCES, skillKey, type AnswerEvent, type CoursePack, type Today } from '#app/lib/tutor/types';
import { NOW } from '../store/fixtures';
import { answer } from '../tutor/events';
import { aCourse, aPart, COURSE_ID } from './courses';

const TODAY = learningDay(NOW);
const keyOf = (part: string): string => skillKey('tr', ownUnitId(COURSE_ID, part));

const person: PersonProfile = { id: 'me', kind: 'person', activeLang: 'tr', explainIn: 'en', lookupsIn: true };
const profile: LanguageProfile = { id: 'tr', kind: 'language', glossLang: 'en', size: 'normal', source: 'own', startUnit: null };

let store: Store;
let shelf: Shelf;

beforeEach(async () => {
  store = createMemoryStore({ fold: foldCard, now: () => NOW });
  shelf = createShelf({ store, now: () => NOW });
  await store.rows.profile.put(person);
  await store.rows.profile.put(profile);
});

const withParts = (version: number, ...parts: string[]): OwnCourse => aCourse({ version, parts: parts.map((id) => aPart(id)) });

/** An answer to the first exercise of a part, some days ago. */
function answerTo(part: string, { daysAgo, ...fields }: { daysAgo: number } & Partial<AnswerEvent>): AnswerEvent {
  const day = TODAY - daysAgo;
  return answer({ id: `${part}-${daysAgo}`, itemKey: keyOf(part), day, exercise: 'gap', exerciseId: `${ownUnitId(COURSE_ID, part)}:${part}.1`, ...fields });
}

async function answered(...events: AnswerEvent[]): Promise<void> {
  for (const event of events) await store.reviews.append(event);
}

const none = async () => [];

function planToday(course: CoursePack | null = null): Promise<Today> {
  const planner = createPlanner({
    store,
    buildTime: NOW - DAY_MS,
    course: async () => course,
    ownParts: shelf.parts,
    topicWords: none,
    lemmaOf: async () => null,
    bankSentences: none,
  });
  return planner.planToday(NOW);
}

const skillsIn = (today: Today): string[] => [...new Set(today.full.steps.map(({ itemKey }) => itemKey))].toSorted();

describe('the key of a part of an own course', () => {
  it('holds the whole id, and is not the key of the own sentences', () => {
    assert.equal(unitIdOfKey(keyOf('p1')), `own:${COURSE_ID}:p1`);
    assert.notEqual(unitIdOfKey(keyOf('p1')), OWN_SENTENCES);
    assert.equal(unitIdOfKey(skillKey('tr', OWN_SENTENCES)), OWN_SENTENCES);
    assert.equal(unitIdOfKey('s:de:de.a1.08'), 'de.a1.08');
  });
});

describe('the plan of today', () => {
  it('asks a part that the learner has opened when it is due, and says that it is a rule', async () => {
    await shelf.save({ course: withParts(1, 'p1', 'p2'), origin: { from: 'made' } });
    await answered(answerTo('p1', { daysAgo: 9 }));
    const today = await planToday();
    assert.deepEqual(skillsIn(today), [keyOf('p1')]);
    const at = today.full.steps.findIndex((step) => step.kind === 'exercise');
    assert.deepEqual(today.reasons[at], { kind: 'rule', unitId: ownUnitId(COURSE_ID, 'p1'), isNew: false });
  });

  it('never brings a new part by itself, and an own part opens no unit of the course', async () => {
    await shelf.save({ course: withParts(1, 'p1', 'p2'), origin: { from: 'made' } });
    assert.deepEqual(skillsIn(await planToday()), []);

    const parts = await shelf.parts('tr');
    const [unit] = parts.units;
    assert.ok(unit);
    const course: CoursePack = { schema: 1, lang: 'tr', version: '1', units: [{ ...unit, id: 'tr.a1.01' }], tags: [], scenes: [] };
    assert.deepEqual((await planToday(course)).card.courseOffer, { unitId: 'tr.a1.01' });
    assert.equal((await planToday()).card.courseOffer, null, 'an own part is not offered as the course');
    await store.rows.profile.put({ ...profile, source: 'course', startUnit: 'tr.a1.01' });
    assert.deepEqual(skillsIn(await planToday(course)), ['s:tr:tr.a1.01']);

    // The last unit of the course is met twice, so the next one in the order may open. An own part is not in it.
    const itemKey = 's:tr:tr.a1.01';
    await answered(...[9, 8].map((daysAgo) => answerTo('p1', { daysAgo, id: `course-${daysAgo}`, itemKey, exerciseId: 'tr.a1.01:p1.1' })));
    assert.deepEqual(skillsIn(await planToday(course)), [itemKey]);
  });

  it('opens the next unit of the course also when an own part goes badly', async () => {
    await shelf.save({ course: withParts(1, 'p1'), origin: { from: 'made' } });
    const [unit] = (await shelf.parts('tr')).units;
    assert.ok(unit);
    const units = [{ ...unit, id: 'tr.a1.01' }];
    await store.rows.profile.put({ ...profile, source: 'course', startUnit: null });
    await answered(answerTo('p1', { daysAgo: 1, rating: 'again', verdict: 'miss' }));
    const today = await planToday({ schema: 1, lang: 'tr', version: '1', units, tags: [], scenes: [] });
    assert.ok(skillsIn(today).includes('s:tr:tr.a1.01'));
  });

  it('comes back to a mistake of an own part', async () => {
    await shelf.save({ course: withParts(1, 'p1'), origin: { from: 'made' } });
    const errorTag = `${ownUnitId(COURSE_ID, 'p1')}:person`;
    const missed = ['a', 'b', 'c'].map((id) => answerTo('p1', { daysAgo: 1, id, rating: 'again', verdict: 'miss', errorTag }));
    // Answered well since, so that it is not due.
    await answered(...missed, ...['d', 'e', 'f', 'g'].map((id) => answerTo('p1', { daysAgo: 0, id })));
    const steps = (await planToday()).full.steps.filter((step) => step.kind === 'exercise' && step.why === 'weak-spot');
    assert.ok(steps.length > 0);

    await shelf.remove(COURSE_ID);
    assert.deepEqual(skillsIn(await planToday()), []);
  });
});

describe('a new version of a course', () => {
  it('keeps the calendar of the parts that it still has, and asks nothing of the others', async () => {
    await shelf.save({ course: withParts(1, 'p1', 'p2'), origin: { from: 'made' } });
    await answered(answerTo('p1', { daysAgo: 9 }), answerTo('p1', { daysAgo: 8 }), answerTo('p2', { daysAgo: 9 }));
    const card = await store.cards.get(keyOf('p1'));
    assert.deepEqual(skillsIn(await planToday()), [keyOf('p1'), keyOf('p2')]);

    await shelf.replace({ course: withParts(2, 'p1', 'p3') });
    assert.deepEqual(skillsIn(await planToday()), [keyOf('p1'), keyOf('p3')], 'p2 is gone, and p3 is the next part of a course that was begun');
    assert.deepEqual(await store.cards.get(keyOf('p1')), card);
    assert.equal((await store.reviews.since(0)).length, 3);
  });

  it('keeps an exercise away that the learner has hidden', async () => {
    await shelf.save({ course: withParts(1, 'p1'), origin: { from: 'made' } });
    const { exerciseId, day } = answerTo('p1', { daysAgo: 9 });
    await answered(answerTo('p1', { daysAgo: 9 }));
    await store.reviews.append({ kind: 'hide', id: 'h', itemKey: keyOf('p1'), ref: exerciseId ?? '', at: NOW - DAY_MS, day, deviceId: 'phone' });
    await shelf.replace({ course: withParts(2, 'p1') });
    const { steps } = (await planToday()).full;
    assert.ok(steps.length > 0);
    assert.equal(steps.some((step) => step.kind === 'exercise' && step.exerciseId === exerciseId), false);
  });
});

describe('a course that is removed', () => {
  it('is out of the plan, and the log stays whole', async () => {
    await shelf.save({ course: withParts(1, 'p1'), origin: { from: 'made' } });
    await answered(answerTo('p1', { daysAgo: 9 }));
    const log = await store.reviews.since(0);
    await shelf.remove(COURSE_ID);

    const today = await planToday();
    assert.deepEqual(today.full.steps, []);
    assert.deepEqual(await store.reviews.since(0), log);
    assert.notEqual(today.card.state, 'first', 'the learner has practised before');
  });

  it('has its calendar again when it comes back', async () => {
    await shelf.save({ course: withParts(1, 'p1'), origin: { from: 'made' } });
    await answered(answerTo('p1', { daysAgo: 9 }));
    await shelf.remove(COURSE_ID);
    await shelf.save({ course: withParts(1, 'p1'), origin: { from: 'file' } });
    assert.deepEqual(skillsIn(await planToday()), [keyOf('p1')]);
  });

  it('ends the plan that the learner had started with it, and the rest of the day is planned new', async () => {
    await shelf.save({ course: withParts(1, 'p1', 'p2'), origin: { from: 'made' } });
    await answered(answerTo('p1', { daysAgo: 9 }));
    const { full } = await planToday();
    const rest = full.steps.map((step) => ({ step, isRepeat: false, wordKey: null }));
    await store.kv.set('startedPlan', { day: TODAY, lang: 'tr', settings: settingsOf(profile), mode: full.mode, done: 1, rest });
    assert.deepEqual((await planToday()).resumed?.done, 1);

    await shelf.remove(COURSE_ID);
    const today = await planToday();
    assert.equal(today.resumed, undefined);
    assert.deepEqual(today.full.steps, []);
  });
});
