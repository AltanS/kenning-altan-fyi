import { shuffled, type Random } from '#app/lib/tutor/plan/random';
import type { Step } from '#app/lib/tutor/types';

/** Never two exercises of one skill in a row while another source is left. */
export function interleave(groups: readonly (readonly Step[])[], random: Random): Step[] {
  const queues = shuffled(groups, random).map((steps) => Array.from(steps));
  const total = queues.reduce((sum, queue) => sum + queue.length, 0);
  const mixed: Step[] = [];
  let last: Step[] | null = null;
  for (let count = 0; count < total; count += 1) {
    const open = queues.filter((queue) => queue.length > 0);
    const [next] = open.filter((queue) => queue !== last || open.length === 1).toSorted((a, b) => b.length - a.length);
    const step = next?.shift();
    if (next === undefined || step === undefined) break;
    mixed.push(step);
    last = next;
  }
  return mixed;
}
