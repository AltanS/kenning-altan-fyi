/** One segment of the bar for each step of the page. Pure. */
import { recordKeyOf, type Entry } from './task';
import type { LineStatus, WrittenLine } from './written-line';

/**
 * 'done' is behind the learner and says no more than that: a rule was read, a miss was practised again, or it was
 * before this visit.
 */
export type SegmentState = 'right' | 'missed' | 'done' | 'current' | 'open';

export interface Segment {
  id: string;
  state: SegmentState;
}

const OF_LINE = {
  right: 'right',
  judged: 'right',
  missed: 'missed',
  repeat: 'done',
} as const satisfies Record<LineStatus, SegmentState>;

export interface SegmentInput {
  /** Steps of today's plan from before this visit. */
  before: number;
  queue: readonly Pick<Entry, 'id' | 'task'>[];
  index: number;
  /** What was answered in this visit, in its order. */
  written: readonly Pick<WrittenLine, 'status'>[];
}

export function progressSegments({ before, queue, index, written }: SegmentInput): Segment[] {
  // A rule or a new word is read and leaves no line, so the lines are counted beside the steps.
  const isAnswered = queue.map(({ task }) => recordKeyOf(task) !== null);
  const stateAt = (at: number): SegmentState => {
    if (at === index) return 'current';
    if (at > index) return 'open';
    const line = isAnswered[at] === true ? written[isAnswered.slice(0, at).filter(Boolean).length] : undefined;
    return line === undefined ? 'done' : OF_LINE[line.status];
  };
  const earlier = Array.from({ length: before }, (_, at): Segment => ({ id: `before ${at}`, state: 'done' }));
  return [...earlier, ...queue.map(({ id }, at) => ({ id, state: stateAt(at) }))];
}
