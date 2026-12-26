/** The item mix of SPEC 2 and the four items per error tag of SPEC 2. */
import type { ExerciseType, Unit } from '#app/lib/tutor/types';
import type { UnitPlan } from '../curriculum';
import type { Say } from '../report';

const RANGES = [
  { type: 'choose', min: 5, max: 6 },
  { type: 'gap', min: 9, max: 11 },
  { type: 'form', min: 0, max: 4 },
  { type: 'order', min: 2, max: 3 },
  { type: 'translate', min: 5, max: 7 },
] as const satisfies readonly { type: ExerciseType; min: number; max: number }[];

/** The types of the full mix. A unit whose plan leaves one out cannot reach 24 items inside the upper limits. */
const FULL: readonly ExerciseType[] = ['choose', 'gap', 'order', 'translate'];
const ITEMS_PER_TAG = 4;

export function checkMix(unit: Unit, plan: UnitPlan, say: Say): void {
  const hasFullMix = FULL.every((type) => plan.types.includes(type));
  for (const { type, min, max } of RANGES) {
    const count = unit.items.filter((item) => item.type === type).length;
    // A type the curriculum does not list for this unit is allowed and never required.
    if (plan.types.includes(type) && count < min) say(unit.id, `${count} ${type} items, at least ${min} are needed: add ${min - count}`);
    if (hasFullMix && count > max) say(unit.id, `${count} ${type} items, at most ${max} are allowed: drop or change ${count - max}`);
  }
  for (const tag of plan.tags) checkTag(unit, tag, say);
}

function checkTag(unit: Unit, tag: string, say: Say): void {
  const count = unit.items.filter((item) => item.wrong.some((entry) => entry.tag === tag)).length;
  if (count >= ITEMS_PER_TAG) return;
  say(tag, `named as a wrong answer in ${count} items, ${ITEMS_PER_TAG} are needed: add a wrong answer with this tag to ${ITEMS_PER_TAG - count} more items`);
}
