/** When the practice strip shows on the translate page. */
import { localDay } from '#app/lib/store/entry-id';
import type { KvValues, LearnerItem } from '#app/lib/store/ports';
import type { Today } from '#app/lib/tutor/types';

export interface StripInput {
  today: Today;
  isOff: KvValues['stripOff'];
  /** The learning day of "Not today". */
  hiddenDay: number | null;
  items: readonly Pick<LearnerItem, 'addedAt'>[];
  now: number;
}

export interface Strip {
  steps: number;
  minutes: number;
}

/**
 * null keeps the strip away: there is nothing to do, the reader is done or said "Not today", or Settings has it off.
 * A reader who looked up their first words a minute ago gets no strip either: the words come back tomorrow.
 */
export function stripOf({ today, isOff, hiddenDay, items, now }: StripInput): Strip | null {
  const { card, full } = today;
  if (isOff || hiddenDay === card.day || full.steps.length === 0) return null;
  if (card.state === 'done' || card.state === 'quiet') return null;
  const isBackFromBefore = items.some((item) => localDay(item.addedAt) !== localDay(now));
  if (card.state === 'first' && !isBackFromBefore) return null;
  return { steps: full.steps.length, minutes: card.minutes };
}
