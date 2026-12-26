import assert from 'node:assert/strict';
import { before, describe, it } from 'node:test';

import { REPLAY_MAX } from '#app/lib/tutor/plan/budget';
import { planLines } from '#app/lib/tutor/plan/plan-card';
import { planSession } from '#app/lib/tutor/plan/plan-session';
import { reasonOf } from '#app/lib/tutor/plan/reason';
import { partOf, type Card, type SessionPlan, type Step } from '#app/lib/tutor/types';
import { simulate, UNIT_KEYS, type SimulatedDay } from './simulate';

const SEEDS = Array.from({ length: 20 }, (_, index) => index + 1);

/** The first day on which the twelfth unit is in a plan. */
function lastUnitDay(run: readonly SimulatedDay[]): number | undefined {
  return run.find((day) => day.plan.steps.some((step) => step.kind === 'rule' && step.form === 'full' && step.itemKey === UNIT_KEYS.at(-1)))?.today;
}

/** Exercises that came back within 7 days. */
function earlyRepeats(run: readonly SimulatedDay[]): string[] {
  const seen = new Map<string, number>();
  return run.flatMap(({ today, plan }) =>
    plan.steps.flatMap((step) => {
      if (step.kind !== 'exercise') return [];
      const previous = seen.get(step.exerciseId);
      seen.set(step.exerciseId, today);
      return previous !== undefined && today - previous < 7 ? [`${step.exerciseId} on day ${today}`] : [];
    }),
  );
}

const sentenceOf = ({ steps }: SessionPlan): Step | undefined => steps.find((step) => step.kind === 'exercise' && step.why === 'production');

describe('simulation of 180 days', () => {
  const everyDay: SimulatedDay[][] = [];
  const all: SimulatedDay[][] = [];

  before(() => {
    for (const seed of SEEDS) {
      for (const pool of [24, 16]) everyDay.push(simulate({ days: 180, attend: 1, seed, pool }));
      for (const attend of [0.7, 0.4]) all.push(simulate({ days: 180, attend, seed, pool: 24 }));
    }
    all.push(...everyDay);
  });

  it('never goes over 20 steps, with the repeats of misses', () => {
    const longest = Math.max(...all.flatMap((run) => run.map((day) => day.plan.steps.length)));
    assert.ok(longest + REPLAY_MAX <= 20, String(longest));
  });

  it('never brings an exercise back within 7 days, nor twice in a session', () => {
    assert.deepEqual(all.flatMap(earlyRepeats), []);
  });

  it('makes the same plan from the same input', () => {
    for (const { input, plan } of everyDay[0] ?? []) assert.deepEqual(planSession(input), plan);
  });

  it('draws the same sentence whatever else is new that day, so that two devices do not ask for two', () => {
    const days = everyDay.flat().filter(({ plan }) => sentenceOf(plan) !== undefined);
    assert.ok(days.length > 100);
    for (const { input, plan } of days) assert.deepEqual(sentenceOf(planSession({ ...input, newWords: [], nextSkill: null })), sentenceOf(plan));
  });

  // One seed is luck: single runs spread from 37 to 47. The middle of twenty is the claim.
  it('opens the twelfth unit around day 39 to 43 for a daily learner', () => {
    const days = everyDay.map((run) => lastUnitDay(run) ?? Number.POSITIVE_INFINITY).toSorted((a, b) => a - b);
    const median = days[Math.floor(days.length / 2)] ?? Number.NaN;
    assert.ok(median >= 39 && median <= 43, `median ${median}`);
  });

  it('counts every step once, in the part its kind belongs to', () => {
    for (const { plan } of all.flat()) {
      const reasons = plan.steps.map((step) => reasonOf(step, { card: null, origin: null, lookups: 0 }));
      const lines = planLines(plan, reasons);
      const make = plan.steps.filter((step) => step.kind === 'exercise' && step.why === 'production').length;
      const fresh = plan.steps.filter(
        (step) => step.kind === 'meet-word' || step.kind === 'first-recall' || (step.kind === 'rule' && step.form === 'full') || (step.kind === 'exercise' && step.why === 'new'),
      ).length;
      assert.deepEqual([lines['bring-back'].steps, lines.new.steps, lines.make.steps], [plan.steps.length - make - fresh, fresh, make]);
    }
  });

  it('keeps the short plan to 10 steps with nothing new', () => {
    for (const { input } of everyDay.flat()) {
      // The simulation has no error tags, so one skill is made hot here: a short plan must still leave it out.
      const skills = new Map([...input.skills].map(([key, skill]) => [key, skill.introduced ? { ...skill, heat: 5 } : skill]));
      const { steps } = planSession({ ...input, skills, short: true });
      assert.ok(steps.length <= 10);
      assert.deepEqual(steps.filter((step) => partOf(step) === 'new' || (step.kind === 'exercise' && step.why === 'weak-spot')), []);
    }
  });
});

const card: Card = { itemKey: 'w:de:Haus:en:r', kind: 'word', status: 'active', firstDay: 1, lastDay: 4, dueDay: 5, stability: 2, difficulty: 5, reps: 2, lapses: 1, lastRating: 'again' };

describe('parts and reasons', () => {
  const step: Step = { kind: 'review-word', itemKey: card.itemKey };
  const exercise = { kind: 'exercise', itemKey: 's:de:u01', exerciseId: 'x' } as const;

  it('maps every step kind to a part', () => {
    const steps: Step[] = [
      step,
      { kind: 'meet-word', itemKey: 'k' },
      { kind: 'first-recall', itemKey: 'k' },
      { kind: 'rule', itemKey: 's:de:u01', form: 'full' },
      { kind: 'rule', itemKey: 's:de:u01', form: 'recap' },
      { ...exercise, why: 'due' },
      { ...exercise, why: 'weak-spot' },
      { ...exercise, why: 'new' },
      { ...exercise, why: 'production' },
    ];
    assert.deepEqual(steps.map(partOf), ['bring-back', 'new', 'new', 'new', 'bring-back', 'bring-back', 'bring-back', 'new', 'make']);
  });

  it('says why from facts only', () => {
    const page = { kind: 'page', entryId: 'h:1', day: '2026-12-22' } as const;
    assert.deepEqual(reasonOf(step, { card, origin: page, lookups: 2 }), { kind: 'missed', day: 4 });
    assert.deepEqual(reasonOf(step, { card: null, origin: page, lookups: 2 }), { kind: 'origin', origin: page, lookups: 2 });
    assert.deepEqual(reasonOf(step, { card: null, origin: null, lookups: 0 }), { kind: 'due' });
    assert.deepEqual(reasonOf({ ...exercise, why: 'new' }, { card: null, origin: null, lookups: 0 }), { kind: 'rule', unitId: 'u01', isNew: true });
  });

  it('prints each reason once, the most frequent first', () => {
    const plan: SessionPlan = { mode: 'normal', steps: [step, step, step], dueShown: 3, seconds: 45 };
    const lines = planLines(plan, [{ kind: 'due' }, { kind: 'missed', day: 1 }, { kind: 'missed', day: 2 }]);
    assert.deepEqual(lines['bring-back'].reasons.map((reason) => reason.kind), ['missed', 'due']);
  });
});
