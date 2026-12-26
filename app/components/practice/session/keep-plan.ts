/** What the session writes down after every line, so that "Go on" finds its place again, also after a reload. */
import { unitIdOfKey } from '#app/lib/tutor/plan/item-key';
import type { StartedPlan, StartedStep } from '#app/lib/tutor/today/started-plan';
import { OWN_SENTENCES } from '#app/lib/tutor/types';
import { afterAnswer, type SessionState } from './session-state';
import { recordKeyOf, type Entry } from './task';

/** What stays the same while the session runs. */
export type PlanPlace = Pick<StartedPlan, 'day' | 'lang' | 'settings' | 'mode' | 'done'>;

function startedStep({ step, task, isRepeat }: Entry): StartedStep[] {
  if (step === null) return [];
  const isOwnSentence = step.kind === 'exercise' && unitIdOfKey(step.itemKey) === OWN_SENTENCES;
  return [{ step, isRepeat, wordKey: isOwnSentence ? recordKeyOf(task) : null }];
}

export function planToKeep(state: SessionState, place: PlanPlace): StartedPlan {
  const { queue, index } = afterAnswer(state);
  return { ...place, done: place.done + index, rest: queue.slice(index).flatMap(startedStep) };
}
