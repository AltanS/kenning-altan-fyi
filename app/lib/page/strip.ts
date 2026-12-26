/** When the practice strip shows on the translate page. */
import { localDay } from '#app/lib/store/entry-id';
import type { KvValues, LearnerItem, Store, Stored } from '#app/lib/store/ports';
import type { ReviewEvent, Today } from '#app/lib/tutor/types';

export interface StripInput {
  today: Today;
  isOff: KvValues['stripOff'];
  /** The learning day of "Not today". */
  hiddenDay: number | null;
  items: readonly Pick<LearnerItem, 'addedAt'>[];
  now: number;
}

export interface StripFacts extends Pick<StripInput, 'isOff' | 'hiddenDay'> {
  items: Stored<LearnerItem>[];
  due: number;
  finishedDay: number | null;
  /** The first answer about a new word changes the plan, and no other fact here: that card is due on a later day. */
  newest: ReviewEvent[];
}

/** Only store calls, so a live query can hold it. The plan is made again when one of these facts changes. */
export async function readStripFacts({ rows, cards, reviews, kv }: Store, day: number): Promise<StripFacts> {
  const [items, due, isOff, hiddenDay, finishedDay, newest] = await Promise.all([
    rows.items.list(),
    cards.countDue(day),
    kv.get('stripOff'),
    kv.get('stripHiddenDay'),
    kv.get('lastFinishedDay'),
    reviews.recent(1),
  ]);
  return { items, due, isOff: isOff ?? false, hiddenDay: hiddenDay ?? null, finishedDay: finishedDay ?? null, newest };
}

export interface Strip {
  steps: number;
  minutes: number;
}

/**
 * null keeps the strip away: there is nothing to do, the reader is done or said "Not today", or Settings has it off.
 * A reader who looked up their first words a minute ago gets no strip either: the card of the word has just said that
 * it is in today's practice, with the way there.
 */
export function stripOf({ today, isOff, hiddenDay, items, now }: StripInput): Strip | null {
  const { card, full } = today;
  if (isOff || hiddenDay === card.day || full.steps.length === 0) return null;
  if (card.state === 'done' || card.state === 'quiet') return null;
  const isBackFromBefore = items.some((item) => localDay(item.addedAt) !== localDay(now));
  if (card.state === 'first' && !isBackFromBefore) return null;
  return { steps: full.steps.length, minutes: card.minutes };
}
