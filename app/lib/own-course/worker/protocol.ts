/** What the page and the worker of the maker say to each other. The key only ever goes IN. */
import type { PlanDraft } from '../draft';
import type { OwnCourse } from '../format';
import type { MakerProblem } from '../problem';
import type { CourseWish } from '../prompts';
import type { MakerState, PartStep } from '../run';

export type MakerCommand =
  /** First of all. `database` is the open database of the reader, where the run and a kept key lie. */
  | { type: 'open'; database: string }
  | { type: 'connect'; code: string; verifier: string; stay: boolean }
  | { type: 'paste-key'; key: string; stay: boolean }
  | { type: 'stay'; stay: boolean }
  | { type: 'disconnect' }
  /** Ask again what is left on the key. */
  | { type: 'refresh' }
  /** A new course: makes the plan and forgets the run of before. */
  | { type: 'plan'; wish: CourseWish; models: MakerState['models']; limitUsd: number }
  /** Write the planned course, or go on with a run that stopped. A failed part is written anew. */
  | { type: 'go' }
  | { type: 'stop' }
  /** Forget the run, also a finished one. Save the course first. */
  | { type: 'discard' };

export type Account =
  | { connected: false }
  | { connected: true; stayConnected: boolean; limitUsd: number | null; leftUsd: number | null; endsAt: string | null };

export type RunStatus =
  | 'planning'
  /** The model asks back: `reply` is its question. */
  | 'question'
  /** The model will not teach this: `reply` says why. */
  | 'refused'
  /** The plan is there and waits for "go". */
  | 'planned'
  | 'making'
  /** `problem` says why. "go" goes on and pays nothing twice. */
  | 'stopped'
  | 'done';

export interface RunView {
  status: RunStatus;
  wish: CourseWish;
  plan: PlanDraft | null;
  /** Model text: show it as data. */
  reply: string | null;
  parts: { title: string; step: PartStep }[];
  spentUsd: number;
  limitUsd: number;
  /** A guess for the whole course, once the plan is there. */
  estimateUsd: number | null;
  problem: MakerProblem | null;
  course: OwnCourse | null;
}

export type MakerEvent =
  | { type: 'account'; account: Account; problem: MakerProblem | null }
  | { type: 'run'; run: RunView | null };
