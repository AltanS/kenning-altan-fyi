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

/**
 * Repairs events written while a clock ran ahead: more than one day after `today`.
 * Each gets a void and a copy on `today`. Both ids come from the old id, so two devices
 * make the same repair once. The result is what to append; it is empty the second time.
 */
export function repairFutureEvents({ events, today, deviceId }: { events: readonly ReviewEvent[]; today: number; deviceId: string }): ReviewEvent[] {
  return liveEvents(events)
    .filter((event) => event.day > today + 1)
    .flatMap((event): ReviewEvent[] => [
      { kind: 'void', id: `fixvoid:${event.id}`, ref: event.id, itemKey: event.itemKey, at: event.at, day: today, deviceId },
      { ...event, id: `fix:${event.id}`, day: today },
    ]);
}
