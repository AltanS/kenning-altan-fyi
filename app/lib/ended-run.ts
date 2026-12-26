/**
 * What the row of a run says when the worker ended it without a call to a
 * provider, because a reader had started it.
 *
 * It stands in `error` beside the status `failed`. A status of its own would need
 * a migration, and the image before this one could not read it.
 */
export const ENDED_RUN_ERROR = 'ended: readers start no runs on our server any more';
