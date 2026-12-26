/** The time of Practice: every day, every new event and every plan takes it from here. */
import { deviceClock } from '#app/lib/store/clock';
import { trueNow } from '#app/lib/tutor/schedule/clock';

export interface Clock {
  now: number;
  /** The server has answered, so an answer dated far ahead is wrong and not this clock. */
  isConfirmed: boolean;
}

/** The server's time minus the one of this device, null while the server has not answered for a day. The edits are stamped with the same one. */
function serverOffset(): number | null {
  return deviceClock.offsetMs();
}

export function readClock(): Clock {
  const serverOffsetMs = serverOffset();
  return { now: trueNow({ deviceNow: Date.now(), serverOffsetMs }), isConfirmed: serverOffsetMs !== null };
}
