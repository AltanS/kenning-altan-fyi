/**
 * The numbers the Rooms feature runs on, in one place.
 *
 * NO IMPORTS BELONG HERE. This module is reached by the client bundle and by the
 * unit tier.
 */

/** The pg-boss queue a room build ran on. It stays registered, so that a job from before is ended. */
export const ROOM_QUEUE = 'build-room';

/** After this long without a move, the page of an old tab offers to try a `pending` room again. */
export const ROOM_STALE_MS = 600_000;
