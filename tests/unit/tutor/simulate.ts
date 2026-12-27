/**
 * A learner whose true memory is the FSRS curve, ported from design/O3/ref/simulate.ts.
 * It tests the load of the planner, not learning.
 */
import { createSeededRandom } from '#app/lib/tutor/plan/random';
import { costOf } from '#app/lib/tutor/plan/budget';
import { planSession } from '#app/lib/tutor/plan/plan-session';
import { unitGate } from '#app/lib/tutor/plan/unit-gate';
import { foldCard } from '#app/lib/tutor/schedule/fold';
import { recallChance } from '#app/lib/tutor/schedule/fsrs';
import type { Card, ExerciseType, PlanInput, PoolItem, Rating, SessionPlan, Skill, Step } from '#app/lib/tutor/types';
import { answer } from './events';

export interface Simulated {
  days: number;
  attend: number;
  seed: number;
  /** Exercises per unit. */
  pool: number;
}

export interface SimulatedDay {
  today: number;
  input: PlanInput;
  plan: SessionPlan;
}

const TYPES: ExerciseType[] = ['choose', 'choose', 'gap', 'gap', 'gap', 'form', 'order', 'translate'];
export const UNIT_KEYS = Array.from({ length: 12 }, (_, index) => `s:de:u${String(index + 1).padStart(2, '0')}`);

export function simulate(learner: Simulated): SimulatedDay[] {
  const random = createSeededRandom(learner.seed);
  const log = new Map<string, ReturnType<typeof answer>[]>();
  const cards = new Map<string, Card>();
  const seen = new Map<string, number>();
  const run: SimulatedDay[] = [];
  let wordNumber = 0;
  let last: number | null = null;

  const poolOf = (key: string): PoolItem[] =>
    Array.from({ length: learner.pool }, (_, index) => ({ id: `${key}#${index}`, type: TYPES[index % TYPES.length] ?? 'gap', lastSeen: seen.get(`${key}#${index}`) ?? null }));

  const record = ({ step, today, rating, id }: { step: Step; today: number; rating: Rating; id: string }): void => {
    const events = [...(log.get(step.itemKey) ?? []), answer({ id, itemKey: step.itemKey, day: today, rating })];
    log.set(step.itemKey, events);
    const card = foldCard(step.itemKey, events);
    if (card !== null) cards.set(step.itemKey, card);
  };

  for (let today = 0; today < learner.days; today += 1) {
    if (random() > learner.attend) continue;
    const all = [...cards.values()];
    const skills = new Map<string, Skill>(
      UNIT_KEYS.map((key) => [key, { itemKey: key, reps: cards.get(key)?.reps ?? 0, introduced: cards.has(key), heat: 0, pool: poolOf(key) }]),
    );
    const input: PlanInput = {
      today,
      // The reference seeds its plans by the day alone, so this run is the reference run.
      seed: `${today}:0`,
      size: 'normal',
      daysAway: last === null ? null : today - last,
      due: all.filter((card) => card.dueDay <= today),
      load: Array.from({ length: 7 }, (_, index) => all.filter((card) => card.dueDay === today + index + 1).reduce((sum, card) => sum + costOf(card), 0)),
      introducedToday: { words: 0, units: 0 },
      newWords: Array.from({ length: 5 }, (_, index) => `c:w${wordNumber + index}:de:p`),
      nextSkill: unitGate({ order: UNIT_KEYS, requires: new Map(), cards, startAt: 0 }),
      skills,
    };
    const plan = planSession(input);
    run.push({ today, input, plan });

    const before = new Map(cards);
    plan.steps.forEach((step, index) => {
      if (step.kind === 'rule' || step.kind === 'meet-word') return;
      const card = before.get(step.itemKey);
      const chance = card === undefined ? 0.8 : recallChance(card, today);
      const probability = step.kind === 'exercise' ? 0.5 + 0.5 * chance : chance;
      if (step.kind === 'exercise') seen.set(step.exerciseId, today);
      record({ step, today, rating: random() < probability ? 'good' : 'again', id: `${today}:${index}` });
    });
    wordNumber += plan.steps.filter((step) => step.kind === 'meet-word').length;
    last = today;
  }
  return run;
}
