/** Which screen of /practice/own/new the run asks for. */
import type { RunView } from './worker/protocol';

export type MakerScreenName = 'loading' | 'wish' | 'paste' | 'open-run' | 'planning' | 'question' | 'refused' | 'plan' | 'writing' | 'saving';

export interface ScreenInput {
  /** The maker has said what it has kept. */
  isReady: boolean;
  run: RunView | null;
  /** The reader came to make a new course. */
  wantsNew: boolean;
  isPasting: boolean;
}

/** A run that the learner paid for and would lose: planned or further, and not saved yet. */
function isUnfinished({ status, plan }: RunView): boolean {
  return status === 'planned' || status === 'making' || (status === 'stopped' && plan !== null);
}

/** The screens before and while money is spent: there a key without a limit is said. */
const SPENDS: ReadonlySet<string> = new Set(['wish', 'question', 'plan', 'writing']);

export function showsNoLimit(screen: string): boolean {
  return SPENDS.has(screen);
}

export function screenOf({ isReady, run, wantsNew, isPasting }: ScreenInput): MakerScreenName {
  if (!isReady) return 'loading';
  const form = isPasting ? 'paste' : 'wish';
  if (run === null) return form;
  if (run.status === 'done') return 'saving';
  if (wantsNew) {
    if (isUnfinished(run)) return 'open-run';
    if (run.status !== 'planning') return form;
  }
  if (run.status === 'planned') return 'plan';
  if (run.status === 'making' || run.status === 'stopped') return 'writing';
  return run.status;
}
