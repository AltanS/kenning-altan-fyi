/** What is left of a plan once the answers of today are taken out, see started-plan.ts. Pure. */
import { SKILL_EXERCISES, UNIT_EXERCISES, WEAK_SPOT_EXERCISES } from '#app/lib/tutor/plan/budget';
import { ownPartOf, unitIdOfKey } from '#app/lib/tutor/plan/item-key';
import type { Learner } from '#app/lib/tutor/today/read-learner';
import { settingsOf, type StartedPlan, type StartedStep } from '#app/lib/tutor/today/started-plan';
import { cardKindOf, OWN_SENTENCES, type AnswerEvent, type Skill, type Step, type Unit } from '#app/lib/tutor/types';

export interface ResumeInput {
  started: StartedPlan | null;
  learner: Pick<Learner, 'lang' | 'today' | 'profile' | 'answered'>;
  /** "A few more": the day was done before this plan began. */
  isExtra: boolean;
  units: readonly Unit[];
  /** Its pools leave out what the learner has hidden. */
  skills: ReadonlyMap<string, Skill>;
  /** The words that can be asked: not deleted, not left out, with a meaning in the learner's language. */
  openWords: ReadonlySet<string>;
}

const isOfCourse = (step: Step): step is Extract<Step, { kind: 'rule' | 'exercise' }> =>
  (step.kind === 'rule' || step.kind === 'exercise') && unitIdOfKey(step.itemKey) !== OWN_SENTENCES;

/** False when a new version of the course has lost the unit or the exercise. */
function isInCourse(step: Step, units: readonly Unit[]): boolean {
  if (!isOfCourse(step)) return true;
  const unitId = unitIdOfKey(step.itemKey);
  // The learner changes an own course in the middle of a day. What is gone leaves the plan, and the rest goes on.
  if (ownPartOf(unitId) !== null) return true;
  const unit = units.find(({ id }) => id === unitId);
  return unit !== undefined && (step.kind === 'rule' || unit.items.some(({ id }) => id === step.exerciseId));
}

/** True for an answer of today to exactly this line: the first try or the second one, here or on another device. */
function isAnswerTo({ step, isRepeat, wordKey }: StartedStep, event: AnswerEvent): boolean {
  if (step.kind === 'exercise')
    return event.itemKey === (wordKey ?? step.itemKey) && event.exerciseId === step.exerciseId && event.retry === isRepeat;
  // The card of a rule stands before its exercises, so whoever has answered one has read it.
  if (step.kind === 'rule') return event.itemKey === step.itemKey;
  // A sentence made with a word is recorded against the word, and it is not the question of this line.
  if (event.itemKey !== step.itemKey || event.exercise === 'translate') return false;
  return step.kind === 'meet-word' || event.retry === isRepeat;
}

const withoutAnswers = (entries: readonly StartedStep[], answered: readonly AnswerEvent[]): StartedStep[] =>
  entries.filter((entry) => !answered.some((event) => isAnswerTo(entry, event)));

/** With so many first tries on one day a rule has had its turn, whichever exercises they were. */
const ENOUGH = { due: SKILL_EXERCISES, new: UNIT_EXERCISES, 'weak-spot': WEAK_SPOT_EXERCISES } as const;

/**
 * What the answers of today leave of the plan of the day. Another device may have drawn other exercises for the same
 * rule, or another sentence, so those count by number.
 */
export function restOfDay(entries: readonly StartedStep[], answered: readonly AnswerEvent[]): StartedStep[] {
  const tries = answered.filter((event) => !event.retry);
  // Only a sentence has an exercise and is recorded against a word.
  const hasMadeSentence = tries.some((event) => event.exerciseId !== null && cardKindOf(event.itemKey) === 'word');
  const triesOf = (itemKey: string): number => tries.filter((event) => event.itemKey === itemKey).length;
  const kept = new Map<string, number>();
  return withoutAnswers(entries, answered).filter(({ step, isRepeat }) => {
    if (step.kind !== 'exercise' || isRepeat) return true;
    if (step.why === 'production') return !hasMadeSentence || unitIdOfKey(step.itemKey) !== OWN_SENTENCES;
    const before = kept.get(step.itemKey) ?? 0;
    kept.set(step.itemKey, before + 1);
    return triesOf(step.itemKey) + before < ENOUGH[step.why];
  });
}

function isOpen(entry: StartedStep, { skills, openWords }: ResumeInput): boolean {
  const { step, wordKey } = entry;
  if (!isOfCourse(step)) return openWords.has(wordKey ?? step.itemKey);
  const skill = skills.get(step.itemKey);
  return skill !== undefined && (step.kind === 'rule' || skill.pool.some(({ id }) => id === step.exerciseId));
}

/**
 * The plan with the lines that are left, none when it is through. null when it does not fit any more: it is of another
 * day or another language, the settings have changed, or the course on this device does not have one of its exercises.
 */
export function restOfPlan(input: ResumeInput): StartedPlan | null {
  const { started, learner, units, isExtra } = input;
  if (started === null || started.day !== learner.today || started.lang !== learner.lang) return null;
  if (started.settings !== settingsOf(learner.profile)) return null;
  if (!started.rest.every(({ step }) => isInCourse(step, units))) return null;
  const open = started.rest.filter((entry) => isOpen(entry, input));
  // A second plan may bring back a rule that the first one had. Only its own lines count there.
  return { ...started, rest: isExtra ? withoutAnswers(open, learner.answered) : restOfDay(open, learner.answered) };
}
