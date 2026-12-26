/** The session for one unit, when the learner opens it by hand. The rule first, then its exercises. */
import { SKILL_EXERCISES, UNIT_EXERCISES } from '#app/lib/tutor/plan/budget';
import { pickItems, stagesFor } from '#app/lib/tutor/plan/pick-items';
import { seededFrom } from '#app/lib/tutor/plan/random';
import { poolOf } from '#app/lib/tutor/today/skills';
import { skillKey, type Card, type ReviewEvent, type Step, type Unit } from '#app/lib/tutor/types';

export interface UnitStepsInput {
  unit: Unit;
  card: Card | null;
  events: readonly ReviewEvent[];
  today: number;
  seed: string;
}

export function unitSteps({ unit, card, events, today, seed }: UnitStepsInput): Step[] {
  const itemKey = skillKey(unit.lang, unit.id);
  const isNew = card === null;
  const skill = { itemKey, reps: card?.reps ?? 0, introduced: !isNew, heat: 0, pool: poolOf(unit.items, events) };
  const items = pickItems({
    skill,
    count: isNew ? UNIT_EXERCISES : SKILL_EXERCISES,
    stages: isNew ? [1, 1, 2, 2] : stagesFor(skill.reps),
    today,
    random: seededFrom(seed),
  });
  return [
    { kind: 'rule', itemKey, form: isNew ? 'full' : 'recap' },
    ...items.map((item): Step => ({ kind: 'exercise', itemKey, exerciseId: item.id, why: isNew ? 'new' : 'due' })),
  ];
}
