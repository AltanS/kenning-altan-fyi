/**
 * "Comes back tomorrow, Leave it out". Leaving out is a mark in the review log, so every device of the
 * reader sees it, and taking back cancels the mark. The row of the word does not change.
 */
import type { LearnerItem, Store } from '#app/lib/store/ports';
import { candidateKeys } from '#app/lib/tutor/own-words/recall-items';
import { liveEvents } from '#app/lib/tutor/schedule/fold';
import { conceptKey, learningDay, NEVER, wordKey, type MarkEvent } from '#app/lib/tutor/types';

export type PracticeState = { state: 'out' } | { state: 'in'; inDays: number };

/** The card a new word starts with: see it, recall the meaning. */
function firstKey(row: LearnerItem): string {
  if (row.conceptId !== null) return conceptKey({ conceptId: row.conceptId, lang: row.lang, direction: 'r' });
  return wordKey({ lang: row.lang, lemma: row.lemma, glossLang: row.glossLang, direction: 'r' });
}

export async function practiceState(store: Store, row: LearnerItem, now: number): Promise<PracticeState> {
  const cards = (await store.cards.getMany(candidateKeys(row))).filter((card) => card !== null);
  if (cards.some((card) => card.status !== 'active')) return { state: 'out' };
  const due = Math.min(NEVER, ...cards.map((card) => card.dueDay));
  // A word without a card waits for its turn, and its first turn is tomorrow.
  return { state: 'in', inDays: due === NEVER ? 1 : Math.max(0, due - learningDay(now)) };
}

async function mark(store: Store, input: Pick<MarkEvent, 'kind' | 'itemKey' | 'ref'>, now: number): Promise<void> {
  const deviceId = (await store.kv.get('deviceId')) ?? '';
  await store.reviews.append({ ...input, id: crypto.randomUUID(), at: now, day: learningDay(now), deviceId });
}

/** Every card of the word, and the first one also when it was never asked. */
export async function leaveOut(store: Store, row: LearnerItem, now: number): Promise<void> {
  const cards = (await store.cards.getMany(candidateKeys(row))).flatMap((card) =>
    card === null ? [] : [card.itemKey],
  );
  await Promise.all(
    [...new Set([firstKey(row), ...cards])].map((itemKey) => mark(store, { kind: 'hide', itemKey, ref: itemKey }, now)),
  );
}

export async function takeBack(store: Store, row: LearnerItem, now: number): Promise<void> {
  const logs = await Promise.all(candidateKeys(row).map((itemKey) => store.reviews.forItem(itemKey)));
  const hides = logs.flatMap((events) =>
    liveEvents(events).filter((event) => event.kind === 'hide' && event.ref === event.itemKey),
  );
  await Promise.all(hides.map((hide) => mark(store, { kind: 'void', itemKey: hide.itemKey, ref: hide.id }, now)));
}
