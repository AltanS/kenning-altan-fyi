/** What the line of one part says, from the progress of the run. */
import type { PartView, RunView } from './worker/protocol';

export type PartState = 'writing' | 'checking' | 'ready' | 'notYet' | 'failed';

/** A part that ended with an error of the run is only not written yet: "failed" is for too few good exercises. */
export function partState(part: PartView, { status, problem }: Pick<RunView, 'status' | 'problem'>): PartState {
  if (part.step === 'done') return 'ready';
  if (part.step === 'failed') return problem === null || problem === 'part-failed' ? 'failed' : 'notYet';
  if (status !== 'making') return 'notYet';
  return part.step === 'solving' || part.step === 'ruling' ? 'checking' : 'writing';
}

export function readyParts({ parts }: Pick<RunView, 'parts'>): number {
  return parts.filter((part) => part.step === 'done').length;
}
