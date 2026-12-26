/**
 * When a word comes back, and "Leave it out". Every screen that says one of the two asks here.
 *
 * A word with a card comes back on the day of the card. A word without one waits for the planner, which takes
 * a few new words a day. So its day is read from the plan and never promised.
 *
 * Leaving out is a mark in the review log, so every device of the reader sees it, and taking back cancels
 * the mark. The row of the word does not change.
 */
import type { LearnerItem, Store } from '#app/lib/store/ports';
import { candidateKeys } from '#app/lib/tutor/own-words/recall-items';
import { liveEvents } from '#app/lib/tutor/schedule/fold';
import {
  conceptKey,
  DAY_MS,
  learningDay,
  NEVER,
  wordKey,
  type Card,
  type MarkEvent,
  type PlanToday,
} from '#app/lib/tutor/types';

export type PracticeState = { state: 'out' } | { state: 'waiting' } | { state: 'in'; inDays: number };

/** The card a new word starts with: see it, recall the meaning. */
function firstKey(row: LearnerItem): string {
  if (row.conceptId !== null) return conceptKey({ conceptId: row.conceptId, lang: row.lang, direction: 'r' });
  return wordKey({ lang: row.lang, lemma: row.lemma, glossLang: row.glossLang, direction: 'r' });
}

/** What the store knows of these words. Only store calls, so a live query can hold it. */
export async function readPractice(store: Store, rows: readonly LearnerItem[]): Promise<Card[]> {
  const cards = await store.cards.getMany([...new Set(rows.flatMap(candidateKeys))]);
  return cards.filter((card) => card !== null);
}

interface NewWords {
  /** The words that the day of practice has yet to begin with. */
  toMeet: ReadonlySet<string>;
  /** Met on this day in a session that was stopped: only the first question about them is left. */
  met: ReadonlySet<string>;
}

async function newOn(planToday: PlanToday, at: number): Promise<NewWords> {
  const { full } = await planToday(at);
  const toMeet = new Set(full.steps.flatMap((step) => (step.kind === 'meet-word' ? [step.itemKey] : [])));
  const asked = full.steps.flatMap((step) => (step.kind === 'first-recall' ? [step.itemKey] : []));
  return { toMeet, met: new Set(asked.filter((itemKey) => !toMeet.has(itemKey))) };
}

const NOTHING: NewWords = { toMeet: new Set(), met: new Set() };

export interface PracticeInput {
  rows: readonly LearnerItem[];
  cards: readonly Card[];
  planToday: PlanToday;
  now: number;
}

/** The state of each row, by its id. */
export async function practiceStates({
  rows,
  cards,
  planToday,
  now,
}: PracticeInput): Promise<ReadonlyMap<string, PracticeState>> {
  const today = learningDay(now);
  const cardsOf = (row: LearnerItem): Card[] => {
    const keys = candidateKeys(row);
    return cards.filter((card) => keys.includes(card.itemKey));
  };
  // Who looked a word up a minute ago has just seen it. It comes back tomorrow at the earliest, unless a session of
  // today has shown it: then its first question is still to come today.
  const isFresh = (row: LearnerItem): boolean => learningDay(row.addedAt) === today;
  const unmet = rows.filter((row) => cardsOf(row).length === 0);
  const [newToday, newTomorrow] = await Promise.all(
    unmet.length === 0 ? [NOTHING, NOTHING] : [newOn(planToday, now), newOn(planToday, now + DAY_MS)],
  );

  const stateOf = (row: LearnerItem): PracticeState => {
    const own = cardsOf(row);
    if (own.some((card) => card.status !== 'active')) return { state: 'out' };
    const due = Math.min(NEVER, ...own.map((card) => card.dueDay));
    if (due !== NEVER) return { state: 'in', inDays: Math.max(0, due - today) };
    const isIn = (plan: ReadonlySet<string>): boolean => candidateKeys(row).some((key) => plan.has(key));
    if (isIn(newToday.met) || (!isFresh(row) && isIn(newToday.toMeet))) return { state: 'in', inDays: 0 };
    return isIn(newTomorrow.toMeet) ? { state: 'in', inDays: 1 } : { state: 'waiting' };
  };
  return new Map(rows.map((row) => [row.id, stateOf(row)]));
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
