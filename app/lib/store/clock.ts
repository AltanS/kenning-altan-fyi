/**
 * The time, as far as this device can know it.
 *
 * The newest edit wins, so every stamp tells the time, and the clock of a device can be wrong by years. Each
 * answer of our server carries its own time. The difference is kept, and for a day it corrects this clock.
 * After that nobody can say whether the clock has been changed, so the time counts as not confirmed again.
 */
import { z } from 'zod';

import { STORAGE_KEYS } from '#app/lib/shell/contract';
import { serverOffsetOf, trueNow } from '#app/lib/tutor/schedule/clock';
import { DAY_MS } from '#app/lib/tutor/types';

export interface Clock {
  /** Epoch ms. The time of the server when that is known, else the time of this device. */
  now(): number;
  /** The server has said not long ago what time it is, so `now` can be trusted. */
  isConfirmed(): boolean;
  /** What time it really was when this device showed `deviceTime`. Never later than `now`. */
  correct(deviceTime: number): number;
}

export interface DeviceClock extends Clock {
  /** Reads the `Date` header. Only for answers that are known to come from our own server. */
  learnFrom(answer: Response): void;
  /** The time of the server minus the one of this device. null while it is not known. */
  offsetMs(): number | null;
}

export type ClockStorage = Pick<Storage, 'getItem' | 'setItem'>;

export interface DeviceClockOptions {
  storage?: () => ClockStorage | null;
  deviceNow?: () => number;
}

const savedSchema = z.object({ offsetMs: z.number(), deviceAt: z.number() });
type Saved = z.infer<typeof savedSchema>;

export function createDeviceClock({ storage = browserStorage, deviceNow = Date.now }: DeviceClockOptions = {}): DeviceClock {
  /** For a browser that keeps nothing. */
  let learned: Saved | null = null;

  function offsetMs(): number | null {
    const saved = readSaved(storage()) ?? learned;
    if (saved === null) return null;
    const age = deviceNow() - saved.deviceAt;
    return age >= 0 && age <= DAY_MS ? saved.offsetMs : null;
  }

  const now = (): number => trueNow({ deviceNow: deviceNow(), serverOffsetMs: offsetMs() });

  return {
    now,
    offsetMs,
    isConfirmed: () => offsetMs() !== null,
    correct: (deviceTime) => Math.min(trueNow({ deviceNow: deviceTime, serverOffsetMs: offsetMs() }), now()),
    learnFrom: (answer) => {
      const deviceAt = deviceNow();
      const offset = serverOffsetOf({ dateHeader: answer.headers.get('Date'), deviceNow: deviceAt });
      if (offset === null) return;
      learned = { offsetMs: offset, deviceAt };
      save({ storage: storage(), saved: learned });
    },
  };
}

/** The clock of this page. */
export const deviceClock: DeviceClock = createDeviceClock();

/** A clock that no server has confirmed. */
export function unconfirmedClock(now: () => number): Clock {
  return { now, isConfirmed: () => false, correct: (deviceTime) => Math.min(deviceTime, now()) };
}

function browserStorage(): ClockStorage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

function readSaved(storage: ClockStorage | null): Saved | null {
  try {
    const text = storage?.getItem(STORAGE_KEYS.clock) ?? null;
    return text === null ? null : (savedSchema.safeParse(JSON.parse(text)).data ?? null);
  } catch {
    return null;
  }
}

function save({ storage, saved }: { storage: ClockStorage | null; saved: Saved }): void {
  try {
    storage?.setItem(STORAGE_KEYS.clock, JSON.stringify(saved));
  } catch {
    // A full or blocked storage. This page knows the time all the same.
  }
}
