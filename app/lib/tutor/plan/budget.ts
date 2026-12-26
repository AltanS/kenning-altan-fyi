import type { Card, Size } from '#app/lib/tutor/types';

/** Planned steps. Up to REPLAY_MAX misses come back on top, so a normal session has at most 20. */
export const BUDGET = { short: 10, normal: 16, long: 24 } as const satisfies Record<Size, number>;
export const REPLAY_MAX = 4;
/** Steps per day that the coming week may hold on average before new material stops. */
export const LOAD_TARGET = 10;
export const RETURN_AFTER_DAYS = 14;
export const RETURN_BUDGET = 12;
export const MAX_NEW_WORDS = 5;
export const FIRST_DAY_WORDS = 3;
export const MAX_DUE_SKILLS = 2;
export const SKILL_EXERCISES = 3;
export const UNIT_EXERCISES = 4;
export const WEAK_SPOT_EXERCISES = 2;
export const HEAT_FLOOR = 1.5;
/** An exercise rests this many days before it comes again. */
export const REST_DAYS = 7;

export function costOf(card: Card): number {
  return card.kind === 'skill' ? SKILL_EXERCISES : 1;
}
