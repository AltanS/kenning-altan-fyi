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

/** A clock that is ahead by less heals itself: the card only comes due that much later. */
const REPAIR_AFTER_DAYS = 30;

/**
 * Takes out answers that THIS device wrote while its clock ran far ahead. Only its own: a device whose clock
 * is behind would else take back the real answers of every other device. It writes a void and no copy: no field of the
 * event says on which day it was really given, so a copy would differ from device to device. The void
 * is made from the answer alone, so a second run writes the same record. The item comes up again, and a
 * void of the void brings the answer back. Marks stay, their day changes nothing.
 * The result is what to append, it is empty the second time.
 */
export function repairFutureEvents({ events, today, deviceId }: { events: readonly ReviewEvent[]; today: number; deviceId: string }): ReviewEvent[] {
  return liveEvents(events)
    .filter((event) => event.kind === 'answer' && event.deviceId === deviceId && event.day > today + REPAIR_AFTER_DAYS)
    .map(({ id, itemKey, at, day }): ReviewEvent => ({ kind: 'void', id: `fixvoid:${id}`, ref: id, itemKey, at, day, deviceId }));
}
