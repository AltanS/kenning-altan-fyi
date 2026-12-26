import { DAY_MS } from '#app/lib/tutor/types';

/** The day number of a calendar day 'YYYY-MM-DD'. A learning day is counted the same way. */
export function dayNumber(day: string): number | null {
  const at = Date.parse(`${day}T00:00:00Z`);
  return Number.isNaN(at) ? null : Math.floor(at / DAY_MS);
}

/** How a day is named next to today. The words for today and yesterday live in the locale files. */
export type DayLabel =
  { kind: 'today' } | { kind: 'yesterday' } | { kind: 'tomorrow' } | { kind: 'date'; text: string };

/** A weekday within the week around today, else the date. Two dates never share one weekday name. */
export function dayLabel({ day, today, uiLanguage }: { day: number; today: number; uiLanguage: string }): DayLabel {
  const distance = day - today;
  if (distance === 0) return { kind: 'today' };
  if (distance === -1) return { kind: 'yesterday' };
  if (distance === 1) return { kind: 'tomorrow' };
  const options: Intl.DateTimeFormatOptions =
    Math.abs(distance) < 7 ? { weekday: 'long' } : { day: 'numeric', month: 'long' };
  return {
    kind: 'date',
    text: new Intl.DateTimeFormat(uiLanguage, { ...options, timeZone: 'UTC' }).format(day * DAY_MS),
  };
}
