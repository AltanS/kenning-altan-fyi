import type { Unit } from '#app/lib/tutor/types';
import { unitOf, type Entry } from './task';

/**
 * The rule beside the line of now: its own one, or else the last one that the learner met in this visit. null while the
 * rule itself is on the page, and before a rule was met, because a rule to come is not given away.
 */
export function railUnit({ queue, index }: { queue: readonly Pick<Entry, 'task'>[]; index: number }): Unit | null {
  const task = queue[index]?.task;
  if (task === undefined || task.kind === 'rule' || task.kind === 'topic') return null;
  const met = queue.slice(0, index + 1).map((entry) => unitOf(entry.task));
  return met.findLast((unit) => unit !== null) ?? null;
}
