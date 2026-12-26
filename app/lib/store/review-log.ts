/** The review log and the cards on Dexie. A card is always the fold of its events. Nothing else writes one. */
import { Dexie } from 'dexie';

import { DAY_MS, learningDay, type Card, type FoldCard, type ReviewEvent } from '#app/lib/tutor/types';
import type { Clock } from './clock';
import type { KenningDb } from './db';
import type { Cards, ReviewLog } from './ports';
import { duplicateEvent, toEvent, UNSENT, type SavedEvent } from './saved-row';
import { wellFormedRow } from './well-formed';

export interface Folding {
  db: KenningDb;
  clock: Clock;
  fold: FoldCard;
}

export function dexieReviews({ db, clock, fold }: Folding): ReviewLog {
  return {
    append: async (event) =>
      db.transaction('rw', db.reviews, db.cards, async () => {
        const known = await db.reviews.get(event.id);
        if (known !== undefined) throw duplicateEvent(event.id);
        await db.reviews.add({ ...datedEvent({ event: wellFormedRow(event), clock }), dirty: UNSENT });
        return refoldCard({ db, clock, fold, itemKey: event.itemKey });
      }),
    recent: async (limit) => {
      const newestFirst = db.reviews.orderBy('at');
      // Turns this Dexie collection around in place. It is not an array.
      newestFirst.reverse();
      return toEvents(await newestFirst.limit(limit).toArray());
    },
    since: async (time) => toEvents(await db.reviews.where('at').aboveOrEqual(time).toArray()),
    forItem: (itemKey) => eventsOf(db, itemKey),
  };
}

export function dexieCards(db: KenningDb): Cards {
  return {
    due: async (day, limit) => db.cards.where('dueDay').belowOrEqual(day).limit(limit).toArray(),
    countDue: async (day) => db.cards.where('dueDay').belowOrEqual(day).count(),
    upcoming: async (fromDay, toDay) => db.cards.where('dueDay').between(fromDay, toDay, true, true).toArray(),
    get: async (itemKey) => (await db.cards.get(itemKey)) ?? null,
    getMany: async (itemKeys) => (await db.cards.bulkGet(itemKeys)).map((card) => card ?? null),
  };
}

/**
 * Folds one item again from its full log. Call it inside a read-write transaction on both tables.
 * "Everything since the last fold" would be wrong: an offline device can deliver old events late.
 */
export async function refoldCard({ db, clock, fold, itemKey }: Folding & { itemKey: string }): Promise<Card | null> {
  const card = fold(itemKey, notAhead(await eventsOf(db, itemKey), clock));
  if (card === null) {
    // The last answer was taken back. A card that stays would still fall due.
    await db.cards.delete(itemKey);
    return null;
  }
  await db.cards.put(card);
  return card;
}

/** An answer dated after tomorrow was given on a device whose clock was ahead. Nobody knows that before the clock is confirmed. */
function isAhead(event: ReviewEvent, clock: Clock): boolean {
  if (!clock.isConfirmed()) return false;
  return event.at > clock.now() + DAY_MS || event.day > learningDay(clock.now()) + 1;
}

/** It counts as given today. Else the word would not come up again before that day in the future. */
function datedEvent<T extends ReviewEvent>({ event, clock, latest = clock.now() }: { event: T; clock: Clock; latest?: number }): T {
  if (!isAhead(event, clock)) return event;
  const at = Math.min(clock.correct(event.at), latest);
  return { ...event, at, day: learningDay(at) };
}

/**
 * Answers that were given before the clock was confirmed get their day before they leave the device. An
 * answer that other devices know stays as it is. Call it like {@link refoldCard}.
 */
export async function dateEvents({ db, clock, fold }: Folding): Promise<void> {
  if (!clock.isConfirmed()) return;
  const ahead = (await db.reviews.orderBy('at').toArray()).filter((event) => isAhead(event, clock));
  const unsent = ahead.filter((event) => event.dirty === UNSENT);
  // One millisecond each, so that they stay in the order in which they were given.
  const first = clock.now() - unsent.length;
  await db.reviews.bulkPut(unsent.map((event, index) => datedEvent({ event, clock, latest: first + index })));
  for (const itemKey of new Set(ahead.map((event) => event.itemKey))) await refoldCard({ db, clock, fold, itemKey });
}

/**
 * An answer from the future that came from another device. It counts for the day of the last answer that has
 * a possible day, so every device folds the same card, and the word comes up again.
 */
function notAhead(events: readonly ReviewEvent[], clock: Clock): readonly ReviewEvent[] {
  const possible = events.filter((event) => !isAhead(event, clock));
  if (possible.length === events.length) return events;
  const day = Math.max(0, ...possible.map((event) => event.day));
  return events.map((event) => (isAhead(event, clock) ? { ...event, day } : event));
}

/** Ordered by time, then id, straight from the index. */
async function eventsOf(db: KenningDb, itemKey: string): Promise<ReviewEvent[]> {
  const range = db.reviews.where('[itemKey+at]').between([itemKey, Dexie.minKey], [itemKey, Dexie.maxKey]);
  return toEvents(await range.toArray());
}

function toEvents(saved: readonly SavedEvent[]): ReviewEvent[] {
  return saved.map((event) => toEvent(event));
}
