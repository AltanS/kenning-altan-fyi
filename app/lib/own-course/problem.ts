/**
 * Why a run could not do a step, as a value. A screen turns it into its own words (halt.ts). No text of a provider
 * ever goes to a screen.
 */
import { AI_PROBLEMS } from '#app/lib/ai/model/port';

export const RUN_PROBLEMS = [
  ...AI_PROBLEMS,
  /** The next call could pass the limit of the course. */
  'limit',
  /** A part kept fewer exercises than a part needs. */
  'part-failed',
] as const;

export type RunProblem = (typeof RUN_PROBLEMS)[number];

/**
 * What the screens settings/model-*.tsx compare with. It goes with them.
 */
export type MakerProblem = RunProblem | 'key-ended';
