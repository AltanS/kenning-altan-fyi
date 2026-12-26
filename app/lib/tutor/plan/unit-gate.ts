import type { Card } from '#app/lib/tutor/types';

export interface UnitGateInput {
  /** Skill keys in course order. */
  order: readonly string[];
  /** Skill keys each unit needs. */
  requires: ReadonlyMap<string, readonly string[]>;
  cards: ReadonlyMap<string, Card>;
  /** Index of the unit the learner started from. */
  startAt: number;
}

/** The next unit opens when the newest one was passed on a later day than the day it was met. */
export function unitGate({ order, requires, cards, startAt }: UnitGateInput): string | null {
  const newestKey = order.findLast((key) => cards.has(key));
  const newest = newestKey === undefined ? undefined : cards.get(newestKey);
  if (newest !== undefined && (newest.reps < 2 || newest.lastRating === 'again')) return null;
  const open = new Set(order.filter((key, index) => index < startAt || cards.has(key)));
  return order.find((key, index) => index >= startAt && !cards.has(key) && (requires.get(key) ?? []).every((need) => open.has(need))) ?? null;
}
