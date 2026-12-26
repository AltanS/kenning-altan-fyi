/** The page is written by day. This file groups the entries and names the days. */
import { groupBy } from '#app/lib/page/group-by';
import type { EntryRow } from '#app/lib/store/ports';

export interface PageDay<T> {
  /** 'YYYY-MM-DD' */
  day: string;
  entries: T[];
}

/** Newest day first, and in a day the newest lookup first. */
export function byDay<T extends Pick<EntryRow, 'day' | 'at' | 'id'>>(rows: readonly T[]): PageDay<T>[] {
  const days = groupBy(rows, (row) => row.day);
  return [...days]
    .toSorted(([a], [b]) => (a < b ? 1 : -1))
    .map(([day, entries]) => ({ day, entries: entries.toSorted((a, b) => b.at - a.at || (a.id < b.id ? -1 : 1)) }));
}

/** The first days that together hold at most `most` entries. The first day is always whole. */
export function newestDays<T>(
  days: readonly PageDay<T>[],
  { count, most }: { count: number; most: number },
): PageDay<T>[] {
  let held = 0;
  return days.slice(0, count).filter(({ entries }, index) => {
    held += entries.length;
    return index === 0 || held <= most;
  });
}

function dateOf(day: string): Date {
  return new Date(`${day}T00:00:00Z`);
}

function dayBefore(day: string): string {
  return new Date(dateOf(day).getTime() - 86_400_000).toISOString().slice(0, 10);
}

/** English dates put the day first, because nobody can say which English the reader writes. */
function dateLocale(uiLanguage: string): string {
  return uiLanguage === 'en' ? 'en-GB' : uiLanguage;
}

/** "Saturday, 26 December", and the year when it is not this one. */
export function dayText(day: string, { today, language }: { today: string; language: string }): string {
  const locale = dateLocale(language);
  const isThisYear = day.slice(0, 4) === today.slice(0, 4);
  const weekday = new Intl.DateTimeFormat(locale, { weekday: 'long', timeZone: 'UTC' }).format(dateOf(day));
  const date = new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'long',
    year: isThisYear ? undefined : 'numeric',
    timeZone: 'UTC',
  }).format(dateOf(day));
  return `${weekday}, ${date}`;
}

export type DayName = 'today' | 'yesterday' | null;

export function dayName(day: string, today: string): DayName {
  if (day === today) return 'today';
  return day === dayBefore(today) ? 'yesterday' : null;
}

/** The same text in the same direction, whatever the day. */
export function lookupKey({ from, to, query }: Pick<EntryRow, 'from' | 'to' | 'query'>): string {
  return `${from} ${to} ${query}`;
}

/** For each entry, the newest other day on which the same text was looked up in the same direction. */
export function otherDays(
  rows: readonly Pick<EntryRow, 'id' | 'day' | 'from' | 'to' | 'query'>[],
): Map<string, string> {
  const same = groupBy(rows, lookupKey);
  const found = rows.flatMap((row): [string, string][] => {
    const days = (same.get(lookupKey(row)) ?? []).map((other) => other.day).filter((day) => day !== row.day);
    const newest = days.toSorted().at(-1);
    return newest === undefined ? [] : [[row.id, newest]];
  });
  return new Map(found);
}
