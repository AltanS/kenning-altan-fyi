/** The two facts of the end card, and the mark that the day is done. */
import type { Store } from '#app/lib/store/ports';
import type { Planner } from '#app/lib/tutor/today/create-planner';
import { SAFE_STABILITY_DAYS, type Card } from '#app/lib/tutor/types';
import { readTomorrow } from '../plan/tomorrow';
import type { WordsAndRules } from '../text/count-text';

export interface EndFacts {
  /** Words that passed two weeks in this session. */
  safeNow: number;
  /** What waits tomorrow. */
  tomorrow: WordsAndRules;
  /** True when a second session today would hold something. */
  hasMore: boolean;
  /** True when the reader has looked something up. Without that "your page" is an empty page they never saw. */
  hasPage: boolean;
}

const isSafeWord = (card: Card | undefined): boolean =>
  card !== undefined && card.kind === 'word' && card.stability >= SAFE_STABILITY_DAYS;

export function newlySafe(before: ReadonlyMap<string, Card>, after: ReadonlyMap<string, Card>): number {
  return [...after.values()].filter(
    (card) => card.status === 'active' && isSafeWord(card) && !isSafeWord(before.get(card.itemKey)),
  ).length;
}

export interface EndInput {
  store: Store;
  planner: Pick<Planner, 'planToday'>;
  /** The cards as they were when the session started. */
  before: ReadonlyMap<string, Card>;
  /** What was answered in the session. */
  itemKeys: readonly string[];
  now: number;
}

export async function endSession({ store, planner, before, itemKeys, now }: EndInput): Promise<EndFacts> {
  const cards = await store.cards.getMany([...new Set(itemKeys)]);
  const after = new Map(cards.flatMap((card) => (card === null ? [] : [[card.itemKey, card] as const])));
  const today = await planner.planToday(now);
  return {
    safeNow: newlySafe(before, after),
    tomorrow: await readTomorrow(planner, { today, now }),
    hasMore: today.full.steps.length > 0,
    hasPage: (await store.rows.history.list()).length > 0,
  };
}
