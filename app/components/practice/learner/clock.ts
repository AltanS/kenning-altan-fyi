/** The time of Practice: every day, every new event and every plan takes it from here. */
import { trueNow } from '#app/lib/tutor/schedule/clock';

export interface Clock {
  now: number;
  /** The server has answered, so an answer dated far ahead is wrong and not this clock. */
  isConfirmed: boolean;
}

/**
 * The server's time minus the one of this device, null while the server has not answered.
 * THE ONE PLACE TO CHANGE: the me store will hold `serverOffsetMs`. Until then it is not known.
 */
function serverOffset(): number | null {
  return null;
}

export function readClock(): Clock {
  const serverOffsetMs = serverOffset();
  return { now: trueNow({ deviceNow: Date.now(), serverOffsetMs }), isConfirmed: serverOffsetMs !== null };
}
