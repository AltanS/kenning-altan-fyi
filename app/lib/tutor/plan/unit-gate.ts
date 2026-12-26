import type { Card } from '#app/lib/tutor/types';

export interface UnitGateInput {
  /** Skill keys in course order. */
  order: readonly string[];
  /** Skill keys each unit needs. */
  requires: ReadonlyMap<string, readonly string[]>;
  cards: ReadonlyMap<string, Card>;
  /** Index of the unit the learner started from. */
  startAt: number;
  /** Units with no exercise left, all hidden as broken. */
  empty?: ReadonlySet<string>;
}

/**
 * The unit the learner chose opens at once. After it, the next unit opens when the one met last was
 * passed on a later day than the day it was met. A unit that was left out blocks nothing.
 */
export function unitGate({ order, requires, cards, startAt, empty = new Set() }: UnitGateInput): string | null {
  const isUnmet = (key: string): boolean => !cards.has(key) && !empty.has(key);
  const chosen = order[startAt];
  if (chosen !== undefined && isUnmet(chosen)) return chosen;
  const met = order.flatMap((key) => cards.get(key) ?? []).filter((card) => card.status === 'active' && !empty.has(card.itemKey));
  const newest = met.toSorted((a, b) => a.firstDay - b.firstDay).at(-1);
  if (newest !== undefined && (newest.reps < 2 || newest.lastRating === 'again')) return null;
  const open = new Set(order.filter((key, index) => index < startAt || !isUnmet(key)));
  return order.find((key, index) => index >= startAt && isUnmet(key) && (requires.get(key) ?? []).every((need) => open.has(need))) ?? null;
}
