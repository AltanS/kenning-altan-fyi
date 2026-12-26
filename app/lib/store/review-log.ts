/** The review log and the cards on Dexie. A card is always the fold of its events. Nothing else writes one. */
import { Dexie } from 'dexie';

import type { Card, FoldCard, ReviewEvent } from '#app/lib/tutor/types';
import type { KenningDb } from './db';
import type { Cards, ReviewLog } from './ports';
import { duplicateEvent, toEvent, type SavedEvent } from './saved-row';

export function dexieReviews({ db, fold }: { db: KenningDb; fold: FoldCard }): ReviewLog {
  return {
    append: async (event) =>
      db.transaction('rw', db.reviews, db.cards, async () => {
        const known = await db.reviews.get(event.id);
        if (known !== undefined) throw duplicateEvent(event.id);
        await db.reviews.add({ ...event, dirty: 1 });
        return refoldCard({ db, fold, itemKey: event.itemKey });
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
export async function refoldCard({
  db,
  fold,
  itemKey,
}: {
  db: KenningDb;
  fold: FoldCard;
  itemKey: string;
}): Promise<Card | null> {
  const card = fold(itemKey, await eventsOf(db, itemKey));
  if (card === null) {
    // The last answer was taken back. A card that stays would still fall due.
    await db.cards.delete(itemKey);
    return null;
  }
  await db.cards.put(card);
  return card;
}

/** Ordered by time, then id, straight from the index. */
async function eventsOf(db: KenningDb, itemKey: string): Promise<ReviewEvent[]> {
  const range = db.reviews.where('[itemKey+at]').between([itemKey, Dexie.minKey], [itemKey, Dexie.maxKey]);
  return toEvents(await range.toArray());
}

function toEvents(saved: readonly SavedEvent[]): ReviewEvent[] {
  return saved.map((event) => toEvent(event));
}
