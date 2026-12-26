import { REST_DAYS } from '#app/lib/tutor/plan/budget';
import { shuffled, type Random } from '#app/lib/tutor/plan/random';
import type { ExerciseType, PoolItem, Skill } from '#app/lib/tutor/types';

type Stage = 1 | 2 | 3;

const STAGE = { choose: 1, gap: 2, form: 2, order: 2, translate: 3 } as const satisfies Record<ExerciseType, Stage>;

/** A young skill starts by recognising. Later it produces more. */
export function stagesFor(reps: number): Stage[] {
  return reps <= 1 ? [1, 2, 2] : [2, 2, 3];
}

export interface PickInput {
  skill: Skill;
  count: number;
  stages: readonly Stage[];
  today: number;
  random: Random;
}

/** Exercises for one skill: rested first, then the stage that fits, then unseen, then a mix of types, then chance. */
export function pickItems({ skill, count, stages, today, random }: PickInput): PoolItem[] {
  const pool = shuffled(skill.pool, random);
  const chosen: PoolItem[] = [];
  for (let slot = 0; slot < count; slot += 1) {
    const stage = stages[slot % stages.length] ?? 2;
    const score = (item: PoolItem): number => {
      const age = item.lastSeen === null ? null : today - item.lastSeen;
      const unrested = age !== null && age < REST_DAYS ? 1000 - age : 0;
      const seen = item.lastSeen === null ? 0 : 4;
      const sameType = chosen.some((other) => other.type === item.type) ? 2 : 0;
      return unrested + Math.abs(STAGE[item.type] - stage) * 10 + seen + sameType;
    };
    const [best] = pool.filter((item) => !chosen.includes(item)).toSorted((a, b) => score(a) - score(b));
    if (best !== undefined) chosen.push(best);
  }
  return chosen;
}
