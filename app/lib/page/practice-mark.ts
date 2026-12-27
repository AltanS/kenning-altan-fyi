/**
 * When a word comes back, and "Leave it out". Every screen that says one of the two asks here.
 *
 * THE PLAN SAYS IT, NOT THE CLOCK. What the plan of today holds is in today's practice, also a word that was looked
 * up a minute ago: Practice counts it already. A card that is due on a later day comes back on that day. For all
 * others the plan of tomorrow is asked, and a word that has no place there either waits for its turn. A card that is
 * due tomorrow is one of them once today is done. Before that the plan of tomorrow still holds the work of today.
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

/** The words that the practice of a day asks about. A day that is done holds none: "A few more" is an extra. */
async function wordsOn(planToday: PlanToday, at: number): Promise<ReadonlySet<string>> {
  const { card, full } = await planToday(at);
  if (card.state === 'done') return new Set();
  return new Set(full.steps.map((step) => step.itemKey));
}

const NONE: ReadonlySet<string> = new Set();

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
  const cardOf = new Map(cards.map((card) => [card.itemKey, card]));
  const words = rows.map((row) => {
    const keys = candidateKeys(row);
    const own = keys.flatMap((key) => cardOf.get(key) ?? []);
    const dueDay = Math.min(NEVER, ...own.map((card) => card.dueDay));
    return {
      id: row.id,
      isOut: own.some((card) => card.status !== 'active'),
      isOn: (day: ReadonlySet<string>): boolean => keys.some((key) => day.has(key)),
      /** null for a word without a card, and for one whose day has come. */
      laterIn: dueDay > today && dueDay !== NEVER ? dueDay - today : null,
    };
  });
  const heldToday = words.every(({ isOut }) => isOut) ? NONE : await wordsOn(planToday, now);
  const isDone = heldToday.size === 0;
  const asksTomorrow = (laterIn: number | null): boolean => laterIn === null || (laterIn === 1 && isDone);
  const isOpen = words.some(({ isOut, isOn, laterIn }) => !isOut && !isOn(heldToday) && asksTomorrow(laterIn));
  const heldTomorrow = isOpen ? await wordsOn(planToday, now + DAY_MS) : NONE;

  const stateOf = ({ isOut, isOn, laterIn }: (typeof words)[number]): PracticeState => {
    if (isOut) return { state: 'out' };
    if (isOn(heldToday)) return { state: 'in', inDays: 0 };
    if (laterIn !== null && !asksTomorrow(laterIn)) return { state: 'in', inDays: laterIn };
    return isOn(heldTomorrow) ? { state: 'in', inDays: 1 } : { state: 'waiting' };
  };
  return new Map(words.map((word) => [word.id, stateOf(word)]));
}

/** The state of one word, read now. null for a word that has no row in practice. */
export async function practiceOf(
  store: Store,
  { id, planToday, now }: Pick<PracticeInput, 'planToday' | 'now'> & { id: string },
): Promise<PracticeState | null> {
  const row = await store.rows.items.get(id);
  if (row === null) return null;
  const states = await practiceStates({ rows: [row], cards: await readPractice(store, [row]), planToday, now });
  return states.get(id) ?? null;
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
