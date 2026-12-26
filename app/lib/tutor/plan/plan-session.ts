import {
  BUDGET,
  costOf,
  FIRST_DAY_WORDS,
  HEAT_FLOOR,
  LOAD_TARGET,
  MAX_DUE_SKILLS,
  MAX_NEW_WORDS,
  REST_DAYS,
  RETURN_AFTER_DAYS,
  RETURN_BUDGET,
  SKILL_EXERCISES,
  UNIT_EXERCISES,
  WEAK_SPOT_EXERCISES,
} from '#app/lib/tutor/plan/budget';
import { interleave } from '#app/lib/tutor/plan/interleave';
import { pickItems, stagesFor } from '#app/lib/tutor/plan/pick-items';
import { seededFrom, shuffled, type Random } from '#app/lib/tutor/plan/random';
import { recallChance } from '#app/lib/tutor/schedule/fsrs';
import type { Card, Mode, PlanInput, PlanSession, PoolItem, Skill, Step, StepWhy } from '#app/lib/tutor/types';

/** Judgement, reading the feedback included. Replace with medians from the first weeks of use. */
const SECONDS = { 'review-word': 15, exercise: 25, rule: 45, 'meet-word': 12, 'first-recall': 15 } as const satisfies Record<Step['kind'], number>;

interface DrawInput {
  itemKey: string;
  count: number;
  stages: readonly (1 | 2 | 3)[];
  why: StepWhy;
  /** Which exercises of the pool may be drawn at all. All of them when left out. */
  allow?: (item: PoolItem) => boolean;
  /** Its own chance, when the draw must not depend on what was drawn before it. */
  random?: Random;
}

type Draw = (input: DrawInput) => Step[];

/** Hands out exercises, and knows what a skill has left. */
interface Drawer {
  draw: Draw;
  /** Skills that still hold an exercise that passes. */
  withExercise: (skills: readonly Skill[], allow: (item: PoolItem) => boolean) => Skill[];
}

/** Hands out exercises and never the same one twice in a session. */
function drawer({ skills, today, random: shared }: { skills: ReadonlyMap<string, Skill>; today: number; random: Random }): Drawer {
  const used = new Set<string>();
  const freeOf = (skill: Skill, allow: (item: PoolItem) => boolean): PoolItem[] => skill.pool.filter((item) => !used.has(item.id) && allow(item));
  const draw: Draw = ({ itemKey, count, stages, why, allow = () => true, random = shared }) => {
    const skill = skills.get(itemKey);
    if (skill === undefined) return [];
    return pickItems({ skill: { ...skill, pool: freeOf(skill, allow) }, count, stages, today, random }).map((item): Step => {
      used.add(item.id);
      return { kind: 'exercise', itemKey, exerciseId: item.id, why };
    });
  };
  return { draw, withExercise: (candidates, allow) => candidates.filter((skill) => freeOf(skill, allow).length > 0) };
}

/** Only a sentence of one's own makes "make a sentence", and only one that rested. */
function sentenceFor(today: number): (item: PoolItem) => boolean {
  return (item) => item.type === 'translate' && (item.lastSeen === null || today - item.lastSeen >= REST_DAYS);
}

export function secondsOf(steps: readonly Step[]): number {
  return steps.reduce((sum, step) => sum + SECONDS[step.kind], 0);
}

function modeOf(daysAway: number | null): Mode {
  if (daysAway === null) return 'first';
  return daysAway >= RETURN_AFTER_DAYS ? 'return' : 'normal';
}

function budgetOf({ size, short }: PlanInput, mode: Mode): number {
  const budget = BUDGET[short ? 'short' : size];
  return mode === 'return' ? Math.min(RETURN_BUDGET, budget) : budget;
}

/** Yesterday's misses first, then the items most likely to be still known. The key breaks ties. */
export function rankDue(due: readonly Card[], today: number): Card[] {
  return due
    .map((card) => ({ card, lapse: card.lastRating === 'again' ? 1 : 0, chance: recallChance(card, today) }))
    .toSorted((a, b) => b.lapse - a.lapse || b.chance - a.chance || (a.card.itemKey < b.card.itemKey ? -1 : 1))
    .map(({ card }) => card);
}

interface TakenDue {
  words: Card[];
  skills: Card[];
  /** Steps of the budget that are still free. */
  left: number;
}

function takeDue({ due, today, room }: { due: readonly Card[]; today: number; room: number }): TakenDue {
  const words: Card[] = [];
  const skills: Card[] = [];
  let left = room;
  for (const card of rankDue(due, today)) {
    if (costOf(card) > left) continue;
    if (card.kind === 'skill' && skills.length >= MAX_DUE_SKILLS) continue;
    (card.kind === 'skill' ? skills : words).push(card);
    left -= costOf(card);
  }
  return { words, skills, left };
}

/** The skill whose error tags came up most in the last two weeks, when it is not due anyway. */
function hottestSkill(skills: ReadonlyMap<string, Skill>, due: readonly Card[]): Skill | null {
  const [hottest] = [...skills.values()]
    .filter((skill) => skill.introduced && skill.heat >= HEAT_FLOOR && !due.some((card) => card.itemKey === skill.itemKey))
    .toSorted((a, b) => b.heat - a.heat || (a.itemKey < b.itemKey ? -1 : 1));
  return hottest ?? null;
}

/** A new unit or new words. Only called when every due item found a place. */
function newMaterial({ input, mode, left, draw, random }: { input: PlanInput; mode: Mode; left: number; draw: Draw; random: Random }): Step[] {
  const meanLoad = input.load.reduce((sum, steps) => sum + steps, 0) / 7;
  if (mode === 'return' || meanLoad > LOAD_TARGET) return [];
  const { nextSkill, introducedToday, newWords } = input;
  const unit = introducedToday.units === 0 && left >= UNIT_EXERCISES + 1 ? nextSkill : null;
  const unitCost = unit === null ? 0 : UNIT_EXERCISES + 1;
  const loadRoom = unit === null ? Math.ceil((LOAD_TARGET - meanLoad) / 1.5) : 0;
  const wordRoom = mode === 'first' ? FIRST_DAY_WORDS : loadRoom;
  // Each new word costs two steps: meet it, and recall it at the end.
  const count = Math.max(0, Math.min(MAX_NEW_WORDS - introducedToday.words, wordRoom, Math.floor((left - unitCost) / 2), newWords.length));
  const words = newWords.slice(0, count);
  const steps: Step[] = words.map((itemKey) => ({ kind: 'meet-word', itemKey }));
  if (unit !== null) {
    steps.push({ kind: 'rule', itemKey: unit, form: 'full' }, ...draw({ itemKey: unit, count: UNIT_EXERCISES, stages: [1, 1, 2, 2], why: 'new' }));
  }
  const [lastMet, ...others] = words.toReversed();
  const recallOrder = lastMet === undefined ? [] : [...shuffled(others, random), lastMet];
  return [...steps, ...recallOrder.map((itemKey): Step => ({ kind: 'first-recall', itemKey }))];
}

/** One sentence of the learner's own making, from a skill with two good days behind it. */
function productionStep({ ready, inSession, exercises, today, random }: { ready: readonly Skill[]; inSession: readonly Card[]; exercises: Drawer; today: number; random: Random }): Step[] {
  const allow = sentenceFor(today);
  const left = exercises.withExercise(ready, allow);
  const near = left.filter((skill) => inSession.some((card) => card.itemKey === skill.itemKey));
  const [source] = shuffled(near.length > 0 ? near : left, random);
  return source === undefined ? [] : exercises.draw({ itemKey: source.itemKey, count: 1, stages: [3], why: 'production', allow, random });
}

/** Ported from design/O3/ref/planner.ts, which was simulated. Pure: the same input gives the same steps. */
export const planSession: PlanSession = (input) => {
  const { today, skills } = input;
  const random = seededFrom(input.seed);
  const exercises = drawer({ skills, today, random });
  const { draw } = exercises;
  const mode = modeOf(input.daysAway);

  // Room for one production task is held back in a normal session.
  const twoDays = mode === 'normal' ? [...skills.values()].filter((skill) => skill.introduced && skill.reps >= 2) : [];
  const ready = exercises.withExercise(twoDays, sentenceFor(today));
  const room = budgetOf(input, mode) - (ready.length > 0 ? 1 : 0);
  // A skill whose exercises are all hidden has nothing to ask.
  const askable = input.due.filter((card) => card.kind !== 'skill' || (skills.get(card.itemKey)?.pool.length ?? 0) > 0);
  const due = takeDue({ due: askable, today, room });
  let left = due.left;

  const [easiest, ...otherWords] = due.words.toSorted((a, b) => recallChance(b, today) - recallChance(a, today));
  const groups = due.skills.map((card): Step[] => {
    const drills = draw({ itemKey: card.itemKey, count: SKILL_EXERCISES, stages: stagesFor(card.reps), why: 'due' });
    if (mode !== 'return' || left < 1) return drills;
    left -= 1;
    return [{ kind: 'rule', itemKey: card.itemKey, form: 'recap' }, ...drills];
  });

  const hottest = mode === 'normal' && !input.short && left >= WEAK_SPOT_EXERCISES ? hottestSkill(skills, due.skills) : null;
  if (hottest !== null) {
    groups.push(draw({ itemKey: hottest.itemKey, count: WEAK_SPOT_EXERCISES, stages: [1, 2], why: 'weak-spot' }));
    left -= WEAK_SPOT_EXERCISES;
  }

  const allPlaced = due.words.length + due.skills.length === askable.length;
  const fresh = allPlaced && !input.short ? newMaterial({ input, mode, left, draw, random }) : [];
  // The same sentence on another device, also when its plan holds other new things.
  const production = productionStep({ ready, inSession: due.skills, exercises, today, random: seededFrom(`${input.seed}:make`) });

  const review = interleave([otherWords.map((card): Step => ({ kind: 'review-word', itemKey: card.itemKey })), ...groups], random);
  const opener: Step[] = easiest === undefined ? [] : [{ kind: 'review-word', itemKey: easiest.itemKey }];
  const steps = [...opener, ...review, ...fresh, ...production];
  return {
    mode,
    steps,
    dueShown: due.words.length + due.skills.length,
    seconds: secondsOf(steps),
  };
};
