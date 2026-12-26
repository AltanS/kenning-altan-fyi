/** What is left of a plan once the facts of the day are taken out, see day-facts.ts. Pure. */
import { REPLAY_MAX, SKILL_EXERCISES, UNIT_EXERCISES, WEAK_SPOT_EXERCISES } from '#app/lib/tutor/plan/budget';
import { unitIdOfKey } from '#app/lib/tutor/plan/item-key';
import { passRef, type DayFact } from '#app/lib/tutor/today/day-facts';
import { cardKindOf, OWN_SENTENCES, type AnswerEvent, type ExerciseItem, type Step, type Unit } from '#app/lib/tutor/types';

/** One line of a plan. */
export interface DayLine {
  step: Step;
  /** A second try after a miss. It is recorded, and the schedule ignores it. */
  isRepeat: boolean;
  /** The word that a sentence of OWN_SENTENCES is recorded against. null for every other step. */
  wordKey: string | null;
}

/** True for an answer to exactly this line: the first try or the second one. */
function isAnswerTo({ step, isRepeat, wordKey }: DayLine, event: AnswerEvent): boolean {
  if (step.kind === 'exercise')
    return event.itemKey === (wordKey ?? step.itemKey) && event.exerciseId === step.exerciseId && event.retry === isRepeat;
  // The card of a rule stands before its exercises, so whoever has answered one has read it.
  if (step.kind === 'rule') return event.itemKey === step.itemKey;
  // A sentence made with a word is recorded against the word, and it is not the question of this line.
  if (event.itemKey !== step.itemKey || event.exercise === 'translate') return false;
  return step.kind === 'meet-word' || event.retry === isRepeat;
}

/** With so many first tries on one day a rule has had its turn, whichever exercises they were. */
const ENOUGH = { due: SKILL_EXERCISES, new: UNIT_EXERCISES, 'weak-spot': WEAK_SPOT_EXERCISES } as const;

/** The first tries that are still open. A unit practised by hand draws other exercises, so those count by number. */
function firstTries(lines: readonly DayLine[], answered: readonly AnswerEvent[]): DayLine[] {
  const tries = answered.filter((event) => !event.retry);
  // Only a sentence has an exercise and is recorded against a word.
  const hasMadeSentence = tries.some((event) => event.exerciseId !== null && cardKindOf(event.itemKey) === 'word');
  const triesOf = (itemKey: string): number => tries.filter((event) => event.itemKey === itemKey).length;
  const kept = new Map<string, number>();
  return lines
    .filter((line) => !answered.some((event) => isAnswerTo(line, event)))
    .filter(({ step }) => {
      if (step.kind !== 'exercise') return true;
      if (step.why === 'production') return !hasMadeSentence || unitIdOfKey(step.itemKey) !== OWN_SENTENCES;
      const before = kept.get(step.itemKey) ?? 0;
      kept.set(step.itemKey, before + 1);
      return triesOf(step.itemKey) + before < ENOUGH[step.why];
    });
}

/** Another exercise for the same rule, of the same type when there is one. */
export function anotherExercise({ item, items, used }: { item: Pick<ExerciseItem, 'type'>; items: readonly ExerciseItem[]; used: ReadonlySet<string> }): ExerciseItem | null {
  const free = items.filter(({ id }) => !used.has(id));
  return free.find(({ type }) => type === item.type) ?? free.find(({ type }) => type !== 'translate') ?? null;
}

export interface RoundRest {
  rest: DayLine[];
  /** What there was to do, the second tries included. */
  total: number;
  /** The second tries that are done. */
  replayed: number;
}

export interface RoundInput {
  lines: readonly DayLine[];
  facts: readonly DayFact[];
  units: readonly Unit[];
  /** Exercises the learner took out. */
  hidden: ReadonlySet<string>;
}

/** The second try of a line, with another sentence of the rule when the course has one. */
function secondTry({ line, units, used }: { line: DayLine; units: readonly Unit[]; used: ReadonlySet<string> }): DayLine {
  const { step, wordKey } = line;
  if (step.kind !== 'exercise' || wordKey !== null) return { ...line, isRepeat: true };
  const items = units.find(({ id }) => id === unitIdOfKey(step.itemKey))?.items ?? [];
  const item = items.find(({ id }) => id === step.exerciseId);
  const other = item === undefined ? null : anotherExercise({ item, items, used });
  return { step: other === null ? step : { ...step, exerciseId: other.id }, isRepeat: true, wordKey };
}

/** A word can owe two second tries, one for itself and one for the sentence made with it. */
const owedKey = ({ itemKey, exercise }: AnswerEvent): string => `${itemKey} ${exercise === 'translate' && cardKindOf(itemKey) === 'word'}`;

/**
 * What is left: the lines without an answer or a mark, then the second tries that the misses still owe.
 * `total` counts what there was to do, the second tries included, and `replayed` the second tries that are done.
 */
export function restOfRound({ lines, facts, units, hidden }: RoundInput): RoundRest {
  const answered = facts.filter((fact): fact is AnswerEvent => fact.kind === 'answer');
  const passed = new Set(facts.flatMap((fact) => (fact.kind === 'answer' ? [] : [`${fact.ref} ${fact.itemKey}`])));
  const isPassed = ({ step }: DayLine): boolean => (step.kind === 'meet-word' || step.kind === 'rule') && passed.has(`${passRef(step.kind)} ${step.itemKey}`);
  const asking = lines.filter(({ step }) => step.kind !== 'meet-word' && step.kind !== 'rule');
  // Each second try answers the oldest miss of its kind that still waits for one, whether this plan asked it or not.
  const waiting: AnswerEvent[] = [];
  const settled = new Set<AnswerEvent>();
  for (const event of answered) {
    if (!event.retry && event.rating === 'again') waiting.push(event);
    if (!event.retry) continue;
    const index = waiting.findIndex((miss) => owedKey(miss) === owedKey(event));
    const [miss] = index === -1 ? [] : waiting.splice(index, 1);
    if (miss !== undefined) settled.add(miss);
  }
  const misses = answered
    .filter((event) => !event.retry && event.rating === 'again')
    .flatMap((event) => {
      const line = asking.find((candidate) => isAnswerTo(candidate, event));
      return line === undefined ? [] : { line, event };
    })
    .slice(0, REPLAY_MAX);
  const used = new Set([...hidden, ...answered.flatMap(({ exerciseId }) => exerciseId ?? []), ...lines.flatMap(({ step }) => (step.kind === 'exercise' ? [step.exerciseId] : []))]);
  const owed: DayLine[] = [];
  for (const { line, event } of misses) {
    if (settled.has(event)) continue;
    const again = secondTry({ line, units, used });
    if (again.step.kind === 'exercise') used.add(again.step.exerciseId);
    owed.push(again);
  }
  return { rest: [...firstTries(lines.filter((line) => !isPassed(line)), answered), ...owed], total: lines.length + misses.length, replayed: misses.length - owed.length };
}
