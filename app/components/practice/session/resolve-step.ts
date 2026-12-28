/** Turns the steps of the plan into the entries of the page. A step whose word or exercise is gone is left out. */
import {
  OWN_SENTENCES,
  type ResolveExercise,
  type Step,
  type StepReason,
  type Today,
  type Unit,
} from '#app/lib/tutor/types';
import { unitIdOfKey } from '#app/lib/tutor/plan/item-key';
import type { Entry, Task } from './task';
import { meetTask, wordTask, type WordSources } from './word-view';

export interface StepSources extends WordSources {
  units: readonly Unit[];
  resolveExercise: ResolveExercise;
}

/**
 * A sentence of the learner's own is kept by the planner. An exercise of the course comes from the units of this
 * page: the planner holds the language of the plan, and a unit of another language can be practised too.
 */
function exerciseTask(step: Extract<Step, { kind: 'exercise' }>, { units, resolveExercise }: StepSources): Task | null {
  const unitId = unitIdOfKey(step.itemKey);
  if (unitId === OWN_SENTENCES) {
    const resolved = resolveExercise(step);
    return resolved === null ? null : { kind: 'exercise', ...resolved, unit: null, word: null };
  }
  const unit = units.find((candidate) => candidate.id === unitId);
  const item = unit?.items.find((candidate) => candidate.id === step.exerciseId);
  if (unit === undefined || item === undefined) return null;
  return { kind: 'exercise', item, recordKey: step.itemKey, unit, word: null };
}

export function taskOf(step: Step, sources: StepSources): Task | null {
  if (step.kind === 'exercise') return exerciseTask(step, sources);
  if (step.kind === 'meet-word') return meetTask(step.itemKey, sources);
  if (step.kind !== 'rule') return wordTask(step.itemKey, sources);
  const unit = sources.units.find((candidate) => candidate.id === unitIdOfKey(step.itemKey));
  return unit === undefined ? null : { kind: 'rule', unit, form: step.form };
}

const nameOf = (step: Step): string =>
  `${step.kind} ${step.itemKey} ${step.kind === 'exercise' ? step.exerciseId : ''}`;

/** The planner gives reasons for the full plan only. The short plan holds the same words and other exercises. */
export function reasonFor(step: Step, today: Pick<Today, 'full' | 'reasons'>): StepReason | null {
  const same = today.full.steps.findIndex((other) => nameOf(other) === nameOf(step));
  const at =
    same >= 0 ? same : (
      today.full.steps.findIndex((other) => other.itemKey === step.itemKey && other.kind === step.kind)
    );
  return today.reasons[at] ?? null;
}

/** Why a step is on the page. null when nobody knows. */
export type ReasonOfStep = (step: Step) => StepReason | null;

export interface PlannedStep {
  step: Step;
  /** A second try after a miss, from the session that was stopped. */
  isRepeat: boolean;
}

export function entriesOf(
  steps: readonly PlannedStep[],
  { sources, reasonOf }: { sources: StepSources; reasonOf: ReasonOfStep },
): Entry[] {
  return steps.flatMap(({ step, isRepeat }, index) => {
    const task = taskOf(step, sources);
    return task === null ? [] : [{ id: `${index}`, task, step, reason: reasonOf(step), isRepeat }];
  });
}
