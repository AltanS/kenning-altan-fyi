/** What is left of the plan the learner started today, see started-plan.ts. Pure. */
import { unitIdOfKey } from '#app/lib/tutor/plan/item-key';
import { liveEvents } from '#app/lib/tutor/schedule/fold';
import type { Learner } from '#app/lib/tutor/today/read-learner';
import { settingsOf, type StartedPlan, type StartedStep } from '#app/lib/tutor/today/started-plan';
import { OWN_SENTENCES, type AnswerEvent, type Skill, type Step, type Unit } from '#app/lib/tutor/types';

export interface ResumeInput {
  started: StartedPlan | null;
  learner: Pick<Learner, 'lang' | 'today' | 'profile' | 'events'>;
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
  const unit = units.find(({ id }) => id === unitIdOfKey(step.itemKey));
  return unit !== undefined && (step.kind === 'rule' || unit.items.some(({ id }) => id === step.exerciseId));
}

/** True for an answer of today to exactly this line: the first try or the second one, here or on another device. */
function isAnswerTo({ step, isRepeat, wordKey }: StartedStep, event: AnswerEvent): boolean {
  if (step.kind === 'exercise')
    return event.itemKey === (wordKey ?? step.itemKey) && event.exerciseId === step.exerciseId && event.retry === isRepeat;
  // A sentence made with a word is recorded against the word, and it is not the question of this line.
  if (event.itemKey !== step.itemKey || event.exercise === 'translate') return false;
  return step.kind === 'meet-word' || event.retry === isRepeat;
}

function isOpen(entry: StartedStep, { skills, openWords }: ResumeInput): boolean {
  const { step, wordKey } = entry;
  if (!isOfCourse(step)) return openWords.has(wordKey ?? step.itemKey);
  return step.kind === 'rule' || (skills.get(step.itemKey)?.pool.some(({ id }) => id === step.exerciseId) ?? false);
}

/**
 * null when nothing is left, and when the plan does not fit any more: it is of another day or another language, the
 * settings have changed, or the course on this device does not have one of its exercises. Then the day is planned new.
 */
export function restOfPlan(input: ResumeInput): StartedPlan | null {
  const { started, learner, units } = input;
  if (started === null || started.day !== learner.today || started.lang !== learner.lang) return null;
  if (started.settings !== settingsOf(learner.profile)) return null;
  if (!started.rest.every(({ step }) => isInCourse(step, units))) return null;
  const answers = liveEvents(learner.events).filter(
    (event): event is AnswerEvent => event.kind === 'answer' && event.day === learner.today,
  );
  const rest = started.rest.filter((entry) => isOpen(entry, input) && !answers.some((event) => isAnswerTo(entry, event)));
  return rest.length === 0 ? null : { ...started, rest };
}
