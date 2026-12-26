/**
 * The only file that imports ts-fsrs. Version 5 adds methods to `Date.prototype` on import,
 * so the side effect stays behind this one door until version 6 removes it.
 */
import { createEmptyCard, fsrs, type Grade } from 'ts-fsrs';

import { DAY_MS, type Card, type Rating } from '#app/lib/tutor/types';

const GRADES = { again: 1, hard: 2, good: 3, easy: 4 } as const satisfies Record<Rating, Grade>;

/** No fuzz, so two devices agree. No sub-day steps, because due dates are whole learning days. */
const BASE = { request_retention: 0.9, enable_fuzz: false, enable_short_term: false };

/** A word may wait a year. A grammar skill shows new sentences at every review, so at most 60 days. */
const SCHEDULERS = {
  word: fsrs({ ...BASE, maximum_interval: 365 }),
  skill: fsrs({ ...BASE, maximum_interval: 60 }),
} as const;

export interface DayRating {
  day: number;
  rating: Rating;
}

export type Memory = Pick<Card, 'dueDay' | 'stability' | 'difficulty' | 'reps' | 'lapses'>;

/** Replays one rating per learning day, oldest first. The clock time never reaches FSRS: it counts days at UTC midnight. */
export function replayMemory(kind: Card['kind'], ratings: readonly DayRating[]): Memory {
  let card = createEmptyCard(new Date(0));
  for (const { day, rating } of ratings) card = SCHEDULERS[kind].next(card, day * DAY_MS, GRADES[rating]).card;
  return {
    dueDay: Math.round(card.due.getTime() / DAY_MS),
    stability: card.stability,
    difficulty: card.difficulty,
    reps: card.reps,
    lapses: card.lapses,
  };
}

/** Chance from 0 to 1 that the learner still knows the item today. */
export function recallChance(card: Card, today: number): number {
  return SCHEDULERS[card.kind].forgetting_curve(Math.max(0, today - card.lastDay), card.stability);
}
