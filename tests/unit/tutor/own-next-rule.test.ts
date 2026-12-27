/** An own course that was begun gives its next part as the new rule of the day. Never two new rules on one day. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { OwnCourse } from '#app/lib/own-course/format';
import { ownUnitId, toUnit } from '#app/lib/own-course/to-unit';
import type { LanguageProfile, PersonProfile } from '#app/lib/store/ports';
import { createPlanner } from '#app/lib/tutor/today/create-planner';
import { passRef } from '#app/lib/tutor/today/day-facts';
import { DAY_MS, learningDay, skillKey, type CoursePack, type ReviewEvent, type Today, type Unit } from '#app/lib/tutor/types';
import { aCourse, aPart, COURSE_ID } from '../own-course/courses';
import { answer, mark } from './events';
import { fakeStore } from './store-fake';

const NOW = Date.UTC(2026, 11, 26, 12);
const TODAY = learningDay(NOW);
const text = { en: 'x', de: 'x' };

function unit(n: number): Unit {
  const id = `tr.a1.0${n}`;
  return {
    schema: 1,
    id,
    lang: 'tr',
    order: n,
    level: 'A1',
    title: text,
    goal: text,
    requires: [],
    rule: { short: text, body: text, examples: [], contrast: {} },
    tags: [],
    vocab: [],
    items: Array.from({ length: 8 }, (_, index) => ({ id: `${id}.${index}`, type: 'gap' as const, gloss: {}, sentence: '___', accepted: [`a${index}`], wrong: [] })),
    checks: [],
  };
}

const pack: CoursePack = { schema: 1, lang: 'tr', version: '1', units: [unit(1), unit(2), unit(3)], tags: [], scenes: [] };
const person: PersonProfile = { id: 'me', kind: 'person', activeLang: 'tr', explainIn: 'en', lookupsIn: true };
const profile = (source: 'own' | 'course'): LanguageProfile => ({ id: 'tr', kind: 'language', glossLang: 'en', size: 'normal', source, startUnit: source === 'own' ? null : 'tr.a1.01' });

const three = [aPart('p1'), aPart('p2'), aPart('p3')];
const gossip = aCourse({ parts: three });
const OTHER_ID = 'zzzzzzzz12345678';
const bazaar = aCourse({ id: OTHER_ID, title: 'At the bazaar', parts: three });

const ownKey = (partId: string, courseId = COURSE_ID): string => skillKey('tr', ownUnitId(courseId, partId));
const ourKey = (n: number): string => skillKey('tr', `tr.a1.0${n}`);

let count = 0;
/** One right answer on each of these days, counted back from today. */
const practised = (itemKey: string, ...daysAgo: number[]): ReviewEvent[] =>
  daysAgo.map((ago) => answer({ id: `e${(count += 1)}`, itemKey, day: TODAY - ago, at: NOW - ago * DAY_MS }));

interface Input {
  events: ReviewEvent[];
  source?: 'own' | 'course';
  courses?: OwnCourse[];
}

function plannerOf({ events, source = 'own', courses = [gossip] }: Input) {
  return createPlanner({
    store: fakeStore({ events, profile: [person, profile(source)] }),
    buildTime: NOW - DAY_MS,
    course: async () => pack,
    ownParts: async () => {
      const parts = courses.flatMap((course) => course.parts.map((part) => toUnit(course, part)));
      return { units: parts.map((part) => part.unit), tags: parts.flatMap((part) => part.tags) };
    },
    topicWords: async () => [],
    lemmaOf: async () => null,
    bankSentences: async () => [],
  });
}

const planOf = async (input: Input): Promise<Today> => plannerOf(input).planToday(NOW);
const newRules = ({ full }: Today): string[] => full.steps.flatMap((step) => (step.kind === 'rule' && step.form === 'full' ? [step.itemKey] : []));

describe('the next part of an own course', () => {
  it('is the new rule, also for a learner who is in no course of ours', async () => {
    const today = await planOf({ events: practised(ownKey('p1'), 4, 1) });
    assert.deepEqual(newRules(today), [ownKey('p2')]);
    assert.equal(today.card.parts.new.unitId, ownUnitId(COURSE_ID, 'p2'));
    assert.equal(today.card.courseOffer, null, 'one new thing a day, and no second offer beside it');
  });

  it('comes only when the course was begun', async () => {
    const today = await planOf({ events: practised('w:tr:ev:en:r', 1) });
    assert.deepEqual(newRules(today), []);
    assert.deepEqual(today.card.courseOffer, { unitId: 'tr.a1.01' });
  });

  it('waits until the part before it was right on a second day', async () => {
    assert.deepEqual(newRules(await planOf({ events: practised(ownKey('p1'), 1) })), []);
  });

  it('goes on from the part that was begun first', async () => {
    assert.deepEqual(newRules(await planOf({ events: practised(ownKey('p2'), 4, 1) })), [ownKey('p3')]);
  });

  it('stands in the place of the unit when the own course was practised last, or on the same day', async () => {
    const ours = practised(ourKey(1), 6, 3);
    assert.deepEqual(newRules(await planOf({ source: 'course', events: [...ours, ...practised(ownKey('p1'), 4, 1)] })), [ownKey('p2')]);
    assert.deepEqual(newRules(await planOf({ source: 'course', events: [...ours, ...practised(ownKey('p1'), 7, 3)] })), [ownKey('p2')]);
  });

  it('leaves the place to the unit when our course was practised last', async () => {
    const events = [...practised(ourKey(1), 4, 1), ...practised(ownKey('p1'), 6, 3)];
    assert.deepEqual(newRules(await planOf({ source: 'course', events })), [ourKey(2)]);
  });

  it('leaves the place to the unit while no part may open, and when every part was met', async () => {
    const ours = practised(ourKey(1), 6, 3);
    assert.deepEqual(newRules(await planOf({ source: 'course', events: [...ours, ...practised(ownKey('p1'), 1)] })), [ourKey(2)]);
    const all = ['p1', 'p2', 'p3'].flatMap((partId) => practised(ownKey(partId), 5, 1));
    assert.deepEqual(newRules(await planOf({ source: 'course', events: [...ours, ...all] })), [ourKey(2)]);
  });

  it('is taken from the own course that was practised last', async () => {
    const events = [...practised(ownKey('p1'), 6, 3), ...practised(ownKey('p1', OTHER_ID), 4, 1)];
    assert.deepEqual(newRules(await planOf({ events, courses: [gossip, bazaar] })), [ownKey('p2', OTHER_ID)]);
  });
});

describe('one new rule a day', () => {
  it('a part that was begun by hand today is the one', async () => {
    const begun = Array.from({ length: 4 }, (_, index) =>
      answer({ id: `t${index}`, itemKey: ownKey('p1'), day: TODAY, at: NOW - 1000 + index, exerciseId: `x${index}` }),
    );
    const events = [...practised(ourKey(1), 4, 1), ...begun];
    assert.deepEqual(newRules(await planOf({ source: 'course', events })), []);
  });

  it('it stays the one when the course was deleted on the same day', async () => {
    const begun = answer({ id: 't', itemKey: ownKey('p1'), day: TODAY, at: NOW - 1000 });
    const today = await planOf({ source: 'course', events: [...practised(ourKey(1), 4, 1), begun], courses: [] });
    assert.ok(today.full.steps.every((step) => step.itemKey !== ownKey('p1')), 'nothing is asked of a course that is gone');
    assert.deepEqual(newRules(today), [], 'and no second new rule comes in its place');
  });

  it('is the same on a second device after the first answers of the day', async () => {
    const before = [...practised(ourKey(1), 6, 3), ...practised(ownKey('p1'), 4, 1)];
    const morning = await planOf({ source: 'course', events: before });
    assert.deepEqual(newRules(morning), [ownKey('p2')]);
    const due = answer({ id: 'now', itemKey: ourKey(1), day: TODAY, at: NOW - 1000, exerciseId: 'tr.a1.01.0' });
    assert.deepEqual(newRules(await planOf({ source: 'course', events: [...before, due] })), [ownKey('p2')]);
  });
});

describe('a plan that was begun, and a new version of the course', () => {
  it('goes on without the exercise that was taken out, and with another one of the part', async () => {
    const events = practised(ownKey('p1'), 4, 1);
    const [first, ...others] = (await planOf({ events })).full.steps;
    assert.ok(first?.kind === 'rule');
    const [out] = others.flatMap((step) => (step.kind === 'exercise' ? [step.exerciseId] : []));
    assert.ok(out !== undefined);
    const read = mark({ id: 'read', itemKey: first.itemKey, day: TODAY, kind: 'void', ref: passRef('rule') });
    const itemId = out.split(':').at(-1);
    const parts = gossip.parts.map((part) => ({ ...part, items: part.items.filter((item) => item.id !== itemId) }));
    const planner = createPlanner({
      store: fakeStore({ events: [...events, read], profile: [person, profile('own')] }),
      buildTime: NOW - DAY_MS,
      course: async () => pack,
      ownParts: async () => {
        const units = parts.map((part) => toUnit({ ...gossip, version: 2, parts }, part));
        return { units: units.map((part) => part.unit), tags: [] };
      },
      topicWords: async () => [],
      lemmaOf: async () => null,
      bankSentences: async () => [],
    });
    const today = await planner.planToday(NOW);
    assert.equal(today.resumed?.done, 1);
    assert.ok(today.full.steps.every((step) => step.kind !== 'exercise' || step.exerciseId !== out));
    assert.equal(today.full.steps.length, others.length);
  });
});
