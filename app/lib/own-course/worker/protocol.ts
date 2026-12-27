/**
 * What the page and the worker of the maker say to each other. No key ever comes here: the worker asks its models
 * over the port that comes with "open", and the other end of it is the router of the page.
 */
import type { WireAsk } from '#app/lib/ai/model/gate-rpc';
import type { AskResult, ModelRef } from '#app/lib/ai/model/port';
import type { Lang } from '#app/lib/lang';
import type { PlanDraft } from '../draft';
import type { KnownWord } from '../forms/known-words';
import type { OwnCourse } from '../format';
import type { ModelFacts } from '../model-facts';
import type { RunProblem } from '../problem';
import type { CourseWish } from '../prompts';
import type { MakerModels, MakerSize, PartProgress } from '../run';

/** The worker refuses a longer wish, note or answer, and a higher limit, whatever a screen lets through. */
export const WISH_MAX = 300;
export const LIMIT_MAX_USD = 5;

export type MakerCommand =
  /** First of all, with one MessagePort (`PortCall`). `database` is the open database of the reader, where the run lies. */
  | { type: 'open'; database: string }
  /** A new course: makes the plan and forgets the run of before. */
  | { type: 'plan'; wish: CourseWish; models: MakerModels; limitUsd: number; size: MakerSize }
  /**
   * Write the planned course, or go on with a run that stopped. A failed part is written anew. A new limit or new
   * models count from the next step, also while it writes. Saved answers stay.
   */
  | { type: 'go'; limitUsd?: number; models?: MakerModels }
  /** Make the course of the parts that are ready, and write no more. */
  | { type: 'finish' }
  /**
   * Write one part of a saved course again. Replaces the run, as "plan" does. The course of the answer has
   * `version` + 1. `note` is what the learner found wrong.
   */
  | { type: 'rewrite'; course: OwnCourse; partId: string; note: string | null; models: MakerModels; limitUsd: number }
  | { type: 'stop' }
  /** Forget the run, also a finished one. Save the course first. */
  | { type: 'discard' };

/** From the worker to the page, over the port of "open". */
export type PortCall =
  | { type: 'ask'; id: number; ref: ModelRef; request: WireAsk }
  | { type: 'abort'; id: number }
  | { type: 'about'; id: number; ref: ModelRef }
  | { type: 'words'; id: number; lang: Lang };

export type PortReply =
  | { type: 'answer'; id: number; result: AskResult }
  | { type: 'about'; id: number; facts: ModelFacts | null }
  | { type: 'words'; id: number; words: KnownWord[] | null };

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
  models: MakerModels;
  size: MakerSize;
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
  /** Neither of its models costs money, so the limit never stops it. */
  isFree: boolean;
  /** Guesses, null when a price is unknown: the whole course, and what is left to pay. */
  estimateUsd: number | null;
  restUsd: number | null;
  /** What the limit has to grow by so that the rest can be written. 0 when it fits. */
  allowUsd: number | null;
  problem: RunProblem | null;
  /** The model that the problem is about. */
  problemAt: ModelRef | null;
  /** The last question got no answer and was perhaps paid. It is asked again only when the learner says so. */
  isLost: boolean;
  course: OwnCourse | null;
}

/** null: the maker has no run. */
export type MakerEvent = { type: 'run'; run: RunView | null };
