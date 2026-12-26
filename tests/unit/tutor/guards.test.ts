/** One test per rule of the planner that a session depends on. Each fails when its rule is taken out. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { LanguageProfile, LearnerItem, PersonProfile } from '#app/lib/store/ports';
import { LOAD_TARGET, RETURN_BUDGET } from '#app/lib/tutor/plan/budget';
import { pickItems, stagesFor } from '#app/lib/tutor/plan/pick-items';
import { planSession } from '#app/lib/tutor/plan/plan-session';
import { seededFrom } from '#app/lib/tutor/plan/random';
import { createPlanner } from '#app/lib/tutor/today/create-planner';
import { heatByUnit } from '#app/lib/tutor/today/skills';
import {
  DAY_MS,
  learningDay,
  partOf,
  type Card,
  type CoursePack,
  type ExerciseItem,
  type ExerciseType,
  type MarkEvent,
  type PlanInput,
  type PoolItem,
  type Skill,
  type Step,
  type Unit,
} from '#app/lib/tutor/types';
import { answer } from './events';
import { fakeStore, type FakeContent } from './store-fake';

const TODAY = 20_000;
const TYPES: ExerciseType[] = ['choose', 'gap', 'form', 'order', 'translate'];

function pool(key: string): PoolItem[] {
  return Array.from({ length: 20 }, (_, index) => ({ id: `${key}#${index}`, type: TYPES[index % TYPES.length] ?? 'gap', lastSeen: null }));
}

const skill = (itemKey: string, more: Partial<Skill> = {}): Skill => ({ itemKey, reps: 1, introduced: true, heat: 0, pool: pool(itemKey), ...more });

function card(itemKey: string, more: Partial<Card> = {}): Card {
  const kind = itemKey.startsWith('s:') ? 'skill' : 'word';
  return { itemKey, kind, status: 'active', firstDay: 1, lastDay: TODAY - 3, dueDay: TODAY, stability: 3, difficulty: 5, reps: 1, lapses: 0, lastRating: 'good', ...more };
}

const words = (count: number): Card[] => Array.from({ length: count }, (_, index) => card(`w:de:W${index}:en:r`));

function input(more: Partial<PlanInput> = {}): PlanInput {
  return {
    today: TODAY,
    seed: 'seed',
    size: 'normal',
    daysAway: 1,
    due: [],
    load: [0, 0, 0, 0, 0, 0, 0],
    introducedToday: { words: 0, units: 0 },
    newWords: ['w:de:N1:en:r', 'w:de:N2:en:r'],
    nextSkill: null,
    skills: new Map(),
    ...more,
  };
}

const parts = (planned: readonly Step[]): string[] => planned.map(partOf);
const count = (planned: readonly Step[], kind: Step['kind']): number => planned.filter((step) => step.kind === kind).length;

describe('return mode', () => {
  const back = input({ daysAway: 14, due: words(40) });

  it('starts at 14 days, is short and holds nothing new', () => {
    const plan = planSession(back);
    assert.equal(plan.mode, 'return');
    assert.ok(plan.steps.length <= RETURN_BUDGET, String(plan.steps.length));
    assert.ok(!parts(plan.steps).includes('new'));
    assert.equal(planSession({ ...back, daysAway: 13 }).mode, 'normal');
    assert.equal(planSession({ ...back, daysAway: 13 }).steps.length, 16);
    // With room to spare it still takes nothing new.
    assert.equal(count(planSession(input({ daysAway: 14, due: words(2) })).steps, 'meet-word'), 0);
  });

  it('puts a recap card before the drills of a due skill, and only there', () => {
    const key = 's:de:u01';
    const due = [card(key)];
    const skills = new Map([[key, skill(key)]]);
    const [first] = planSession(input({ daysAway: 30, due, skills })).steps;
    assert.deepEqual(first, { kind: 'rule', itemKey: key, form: 'recap' });
    assert.equal(count(planSession(input({ due, skills })).steps, 'rule'), 0);
  });
});

const sepMiss = (id: string, day: number) => ({ ...answer({ id, itemKey: 's:de:de.u1', day, rating: 'again' }), errorTag: 'de.sep' });

describe('weak spots', () => {
  const key = 's:de:u01';
  const hot = new Map([[key, skill(key, { heat: 2 })]]);
  const weak = (more: Partial<PlanInput>): number =>
    planSession(input({ skills: hot, newWords: [], ...more })).steps.filter((step) => step.kind === 'exercise' && step.why === 'weak-spot').length;

  it('adds two exercises for a hot skill that is not due, never in a short or a return session', () => {
    assert.equal(weak({}), 2);
    assert.equal(weak({ short: true }), 0);
    assert.equal(weak({ daysAway: 30 }), 0);
    assert.equal(weak({ skills: new Map([[key, skill(key, { heat: 1 })]]) }), 0);
  });

  it('counts first misses of the last two weeks, at the home of their tag', () => {
    const tags = [{ id: 'de.sep', unit: 'de.u1', label: { en: 'x', de: 'x' }, say: { en: 'x', de: 'x' } }];
    const heat = heatByUnit({ events: [sepMiss('a', TODAY), sepMiss('b', TODAY - 1), sepMiss('c', TODAY - 20)], tags, today: TODAY });
    assert.equal(heat.get('de.u1'), 1.8);
  });
});

describe('the load limit', () => {
  const meets = (load: number): number => count(planSession(input({ load: Array.from({ length: 7 }, () => load) })).steps, 'meet-word');

  const full = Array.from({ length: 7 }, () => LOAD_TARGET + 1);

  it('takes no new word and no new unit when the coming week is full', () => {
    const key = 's:de:u01';
    const fresh = new Map([[key, skill(key, { reps: 0, introduced: false })]]);
    assert.equal(meets(0), 2);
    assert.equal(meets(LOAD_TARGET + 1), 0);
    assert.equal(count(planSession(input({ nextSkill: key, skills: fresh })).steps, 'rule'), 1);
    assert.equal(count(planSession(input({ nextSkill: key, skills: fresh, load: full })).steps, 'rule'), 0);
  });

  it('takes two due skills a day, and nothing new while one has to wait', () => {
    const keys = ['s:de:u01', 's:de:u02', 's:de:u03'];
    const plan = planSession(input({ size: 'long', due: keys.map((key) => card(key)), skills: new Map(keys.map((key) => [key, skill(key)])) }));
    assert.equal(new Set(plan.steps.flatMap((step) => (step.kind === 'exercise' && step.why === 'due' ? [step.itemKey] : []))).size, 2);
    assert.equal(count(plan.steps, 'meet-word'), 0);
  });
});

describe('exercise stages', () => {
  const stagesOf = (reps: number): ExerciseType[] =>
    pickItems({ skill: skill('s:de:u01'), count: 3, stages: stagesFor(reps), today: TODAY, random: seededFrom('a') }).map((item) => item.type);

  it('lets a young skill recognise, and an older one produce', () => {
    const young = stagesOf(1);
    assert.ok(young.includes('choose') && !young.includes('translate'), young.join(' '));
    const old = stagesOf(4);
    assert.ok(old.includes('translate') && !old.includes('choose'), old.join(' '));
  });
});

const NOW = Date.UTC(2026, 11, 26, 12);
const DAY = learningDay(NOW);
const text = { en: 'x', de: 'x' };
const items: ExerciseItem[] = Array.from({ length: 6 }, (_, index) => ({ id: `g${index}`, type: 'gap', gloss: {}, sentence: '___', accepted: ['a'], wrong: [] }));
const unit: Unit = {
  schema: 1, id: 'de.u1', lang: 'de', order: 1, level: 'A1', title: text, goal: text, requires: [],
  rule: { short: text, body: text, examples: [], contrast: {} }, tags: [], vocab: [], items, checks: [],
};
const pack: CoursePack = { schema: 1, lang: 'de', version: '1', units: [unit], tags: [], scenes: [] };
const person: PersonProfile = { id: 'me', kind: 'person', activeLang: 'de', explainIn: 'en', lookupsIn: true };
const profile: LanguageProfile = { id: 'de', kind: 'language', glossLang: 'en', size: 'normal', source: 'course', startUnit: unit.id };

async function steps(content: FakeContent): Promise<Step[]> {
  const planner = createPlanner({
    store: fakeStore({ profile: [person, profile], ...content }),
    buildTime: NOW - 30 * DAY_MS,
    course: async () => pack,
    topicWords: async () => [],
    lemmaOf: async () => null,
    bankSentences: async () => [],
  });
  return (await planner.planToday(NOW)).full.steps;
}

function word(lemma: string, more: Partial<LearnerItem> = {}): LearnerItem {
  return {
    id: `i:de:en:${lemma}`, lang: 'de', lemma, glossLang: 'en', gloss: 'x', glossSource: 'list', conceptId: null, source: 'looked-up',
    entryId: null, context: null, contextGloss: null, contextForm: null, addedAt: NOW, lookups: 1, lastLookupAt: NOW - DAY_MS, ...more,
  };
}

const ownWords: LanguageProfile = { ...profile, source: 'own', startUnit: null };
const met = (planned: readonly Step[]): string[] => planned.flatMap((step) => (step.kind === 'meet-word' ? [step.itemKey] : []));

describe('new words', () => {
  it('come in the order of how often they were looked up', async () => {
    const looked = [word('Einmal', { lastLookupAt: NOW }), word('Zweimal', { lookups: 2, lastLookupAt: NOW - 5 * DAY_MS })];
    assert.deepEqual(met(await steps({ profile: [person, ownWords], items: looked })), ['w:de:Zweimal:en:r', 'w:de:Einmal:en:r']);
  });
});

describe('a second session of the day', () => {
  it('is drawn with another seed', async () => {
    const events = [answer({ id: 'a', itemKey: 's:de:de.u1', day: DAY - 9 })];
    const drawn = async (log: typeof events): Promise<string[]> =>
      (await steps({ events: log })).flatMap((step) => (step.kind === 'exercise' ? [step.exerciseId] : []));
    const first = await drawn(events);
    const answered = first.map((exerciseId, index) => answer({ id: `t${index}`, itemKey: 's:de:de.u1', day: DAY, exercise: 'gap', exerciseId }));
    const second = await drawn([...events, ...answered]);
    assert.notDeepEqual(second, first);
  });
});

describe('one language at a time', () => {
  it('plans no card and no word of another language', async () => {
    const foreign = word('casa', { id: 'i:es:en:casa', lang: 'es' });
    const events = [answer({ id: 'es', itemKey: 'w:es:perro:en:r', day: DAY - 9 }), answer({ id: 'de', itemKey: 'w:de:Hund:en:r', day: DAY - 9 })];
    const keys = (await steps({ profile: [person, ownWords], items: [foreign], events })).map((step) => step.itemKey);
    assert.ok(keys.includes('w:de:Hund:en:r'));
    assert.deepEqual(keys.filter((key) => key.includes(':es:')), []);
  });
});

describe('a broken exercise', () => {
  it('is never asked again once it is marked', async () => {
    const hidden = items.slice(0, 3).map((item): MarkEvent => ({ kind: 'hide', id: `h${item.id}`, ref: item.id, itemKey: 's:de:de.u1', at: NOW - DAY_MS, day: DAY - 1, deviceId: 'phone' }));
    const asked = (await steps({ events: hidden })).flatMap((step) => (step.kind === 'exercise' ? [step.exerciseId] : []));
    assert.equal(asked.length, 3);
    assert.deepEqual(asked.filter((id) => ['g0', 'g1', 'g2'].includes(id)), []);
  });
});
