/**
 * Why the maker could not do a step, as a value. A screen turns it into its own words. No text of a provider
 * ever goes to a screen.
 */
export const MAKER_PROBLEMS = [
  'not-connected',
  'network',
  'key-ended',
  'no-money',
  'busy',
  'model-unavailable',
  'refused',
  /** Broken, cut or wrong JSON, also twice. */
  'unreadable',
  /** The next call could pass the limit of the course. */
  'limit',
  'stopped',
  /** A part kept fewer exercises than a part needs. */
  'part-failed',
  /** Sign-in with the code did not work. */
  'connect-failed',
  'failed',
] as const;

export type MakerProblem = (typeof MAKER_PROBLEMS)[number];
