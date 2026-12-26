/** What the page and the worker of the maker say to each other. The key only ever goes IN. */
import type { PlanDraft } from '../draft';
import type { PriceGuess } from '../estimate';
import type { OwnCourse } from '../format';
import type { MakerProblem } from '../problem';
import type { CourseWish } from '../prompts';
import type { MakerState, PartProgress } from '../run';

/** The worker refuses a longer wish, note or answer, and a higher limit, whatever a screen lets through. */
export const WISH_MAX = 300;
export const LIMIT_MAX_USD = 5;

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
  /**
   * Write the planned course, or go on with a run that stopped. A failed part is written anew. A new limit or new
   * models count from the next step, also while it writes. Saved answers stay.
   */
  | { type: 'go'; limitUsd?: number; models?: MakerState['models'] }
  /** Make the course of the parts that are ready, and write no more. */
  | { type: 'finish' }
  /**
   * Write one part of a saved course again. Replaces the run, as "plan" does. The course of the answer has
   * `version` + 1. `note` is what the learner found wrong.
   */
  | { type: 'rewrite'; course: OwnCourse; partId: string; note: string | null; models: MakerState['models']; limitUsd: number }
  /** What a course costs with these models. Needs no account. */
  | { type: 'price'; models: MakerState['models'] }
  | { type: 'stop' }
  /** Forget the run, also a finished one. Save the course first. */
  | { type: 'discard' };

export type Account =
  | { connected: false }
  | {
      connected: true;
      stayConnected: boolean;
      limitUsd: number | null;
      leftUsd: number | null;
      endsAt: string | null;
      /** 'no-limit': the key can spend all of the account, so it is never kept on the device. */
      warning: 'no-limit' | null;
    };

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

export type PartView = PartProgress & { title: string };

export interface RunView {
  status: RunStatus;
  wish: CourseWish;
  models: MakerState['models'];
  /** When it began, ms since 1970. */
  startedAt: number;
  /** Set when the run writes one part of a saved course again. */
  rewrite: { courseId: string; partId: string } | null;
  plan: PlanDraft | null;
  /** Model text: show it as data. */
  reply: string | null;
  /** One per part of the plan. A rewrite has the one part. */
  parts: PartView[];
  spentUsd: number;
  limitUsd: number;
  /** Guesses, null when a price is unknown: the whole course, and what is left to pay. */
  estimateUsd: number | null;
  restUsd: number | null;
  /** What the limit has to grow by so that the rest can be written. 0 when it fits. */
  allowUsd: number | null;
  problem: MakerProblem | null;
  course: OwnCourse | null;
}

export type MakerEvent =
  | { type: 'account'; account: Account; problem: MakerProblem | null }
  | { type: 'run'; run: RunView | null }
  | { type: 'price'; models: MakerState['models']; price: PriceGuess | null };
