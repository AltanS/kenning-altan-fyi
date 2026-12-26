/**
 * A row from a file can carry any time. One from the future would do harm for as long as it lies ahead: it
 * wins over every edit, it stands on top of the page, and its word does not come up again. The clock of the
 * device that made the file may have been a little fast, so one day is allowed.
 */
import type { JsonValue } from '#app/lib/json';
import { DAY_MS, learningDay, type ReviewEvent } from '#app/lib/tutor/types';
import type { Clock } from './clock';
import { utcDay } from './entry-id';
import type { StampRef } from './ports';
import { secondsOf } from './saved-row';

/** Every field of a row that holds a time in ms. */
const TIMES = ['updatedAt', 'at', 'addedAt', 'lastLookupAt', 'lastReviewedAt'] as const;

/** What this file reads of a row. Every row fits. */
type Timed = StampRef & { day?: JsonValue } & { [K in (typeof TIMES)[number]]?: JsonValue };

export function isPossible({ row, clock }: { row: Timed; clock: Clock }): boolean {
  const last = clock.now() + DAY_MS;
  if (row.lamport > secondsOf(last)) return false;
  // The day of an entry is a local one, and no place is a whole day ahead of UTC.
  if (row.day !== undefined && String(row.day) > utcDay(last)) return false;
  return TIMES.every((field) => row[field] === undefined || Number(row[field]) <= last);
}

export function isPossibleEvent({ event, clock }: { event: ReviewEvent; clock: Clock }): boolean {
  if (!Number.isInteger(event.day) || event.day < 0) return false;
  return event.at <= clock.now() + DAY_MS && event.day <= learningDay(clock.now()) + 1;
}
