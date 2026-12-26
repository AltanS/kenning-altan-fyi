import { learningDay, type ReviewEvent } from '#app/lib/tutor/types';
import { liveEvents } from '#app/lib/tutor/schedule/fold';

export interface TodayInput {
  now: number;
  buildTime: number;
  lastEventDay: number | null;
  offsetMinutes?: number;
}

/**
 * Today for the planner. A clock behind the build (a flat battery) or a flight west
 * never moves the learner back.
 */
export function resolveToday({ now, buildTime, lastEventDay, offsetMinutes }: TodayInput): number {
  const fromClock = learningDay(now, offsetMinutes);
  const buildDay = learningDay(buildTime, 0);
  if (lastEventDay === null) return Math.max(fromClock, buildDay);
  if (now < buildTime) return Math.max(buildDay, lastEventDay);
  return lastEventDay - fromClock === 1 ? lastEventDay : fromClock;
}

/** A device clock that is off by less than this is taken as it is. */
const TOLERATED_OFFSET_MS = 10 * 60_000;

/**
 * The time for every day calculation and every new event. `serverOffsetMs` is the server's time minus the
 * device's, null while no answer of the server has been seen.
 */
export function trueNow({ deviceNow, serverOffsetMs }: { deviceNow: number; serverOffsetMs: number | null }): number {
  if (serverOffsetMs === null || Math.abs(serverOffsetMs) <= TOLERATED_OFFSET_MS) return deviceNow;
  return deviceNow + serverOffsetMs;
}

/** The offset that a `Date` header of the server shows, null when there is none to read. */
export function serverOffsetOf({ dateHeader, deviceNow }: { dateHeader: string | null; deviceNow: number }): number | null {
  const serverNow = dateHeader === null ? Number.NaN : Date.parse(dateHeader);
  return Number.isNaN(serverNow) ? null : serverNow - deviceNow;
}

/** A day ahead of today is another time zone or a late night. More is a wrong clock. */
export function isFutureDay(day: number, today: number): boolean {
  return day > today + 1;
}

/**
 * Takes out the answers of any device that are dated after tomorrow. It only acts when the server has
 * confirmed the clock: without that it may be this clock that is wrong, and nothing is written.
 *
 * It writes a void and no copy, because no field of the event says on which day it was really given.
 * The void is made from the answer alone, so every device writes the same record. The item comes up
 * again, and a void of the void brings the answer back. Marks stay, their day changes nothing.
 * The result is what to append, it is empty the second time.
 */
export function repairFutureEvents({ events, today, isClockConfirmed }: { events: readonly ReviewEvent[]; today: number; isClockConfirmed: boolean; deviceId?: string }): ReviewEvent[] {
  if (!isClockConfirmed) return [];
  return liveEvents(events)
    .filter((event) => event.kind === 'answer' && isFutureDay(event.day, today))
    .map(({ id, itemKey, at, day, deviceId }): ReviewEvent => ({ kind: 'void', id: `fixvoid:${id}`, ref: id, itemKey, at, day, deviceId }));
}
