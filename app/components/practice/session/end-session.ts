/** The two facts of the end card, and the mark that the day is done. */
import type { Store } from '#app/lib/store/ports';
import { langOfKey, ownPartOf, unitIdOfKey } from '#app/lib/tutor/plan/item-key';
import type { Planner } from '#app/lib/tutor/today/create-planner';
import { SAFE_STABILITY_DAYS, type Card } from '#app/lib/tutor/types';
import { unitsOf, type LanguageContent } from '../content/language-content';
import type { LearnerSetup } from '../learner/learner-setup';
import { waitingKeys } from '../learner/word-meaning';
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

const ALL = 100_000;

export interface DueInput {
  content: LanguageContent;
  glossLang: LearnerSetup['glossLang'];
}

/** A part that was deleted keeps its card, and nothing can ask it. */
function isGonePart({ kind, itemKey }: Card, unitIds: ReadonlySet<string>): boolean {
  if (kind !== 'skill') return false;
  const unitId = unitIdOfKey(itemKey);
  return ownPartOf(unitId) !== null && !unitIds.has(unitId);
}

/** True for the cards of this language that can be asked now. `content` has to hold the own courses. */
export async function countedCards(
  store: Pick<Store, 'rows'>,
  { content, glossLang }: DueInput,
): Promise<(card: Card) => boolean> {
  const waiting = waitingKeys(await store.rows.items.list(), { content, glossLang });
  const unitIds = new Set(unitsOf(content).map(({ id }) => id));
  return (card) => langOfKey(card.itemKey) === content.lang && !waiting.has(card.itemKey) && !isGonePart(card, unitIds);
}

/** Cards of this language that are due by `day`. */
export async function countDueBy(
  store: Pick<Store, 'cards' | 'rows'>,
  { day, ...input }: DueInput & { day: number },
): Promise<WordsAndRules> {
  const due = (await store.cards.due(day, ALL)).filter(await countedCards(store, input));
  const words = due.filter((card) => card.kind === 'word').length;
  return { words, rules: due.length - words };
}

export interface EndInput extends DueInput {
  store: Store;
  planner: Pick<Planner, 'planToday'>;
  day: number;
  countsForDay: boolean;
  /** The cards as they were when the session started. */
  before: ReadonlyMap<string, Card>;
  /** What was answered in the session. */
  itemKeys: readonly string[];
  now: number;
}

export async function endSession({
  store,
  planner,
  content,
  glossLang,
  day,
  countsForDay,
  before,
  itemKeys,
  now,
}: EndInput): Promise<EndFacts> {
  const cards = await store.cards.getMany([...new Set(itemKeys)]);
  const after = new Map(cards.flatMap((card) => (card === null ? [] : [[card.itemKey, card] as const])));
  if (countsForDay) await store.kv.set('lastFinishedDay', day);
  const next = await planner.planToday(now);
  return {
    safeNow: newlySafe(before, after),
    tomorrow: await countDueBy(store, { day: day + 1, content, glossLang }),
    hasMore: next.full.steps.length > 0,
    hasPage: (await store.rows.history.list()).length > 0,
  };
}
