/** Which words may be new today, best first, and where each word of the learner came from. */
import { CANDIDATE_MAX_AGE_DAYS, type FavoriteRow, type LearnerItem, type Stored } from '#app/lib/store/ports';
import type { Lang } from '#app/lib/lang';
import { candidateKeys, recallItems } from '#app/lib/tutor/own-words/recall-items';
import type { TopicWord } from '#app/lib/tutor/today/ports';
import { conceptKey, DAY_MS, type Card, type Unit } from '#app/lib/tutor/types';

export function isStarred(row: LearnerItem, favorites: readonly FavoriteRow[]): boolean {
  return favorites.some((favorite) => favorite.lemma === row.lemma && (favorite.from === row.lang || favorite.to === row.lang));
}

/** Starred, then looked up twice, then once. null when the row may not enter: too old, or lookups are switched off. */
function rankOf({ row, favorites, lookupsIn, now }: { row: LearnerItem; favorites: readonly FavoriteRow[]; lookupsIn: boolean; now: number }): number | null {
  if (isStarred(row, favorites)) return 0;
  if (!lookupsIn) return null;
  const isLookup = row.source === 'looked-up' || row.source === 'opened';
  if (isLookup && now - row.lastLookupAt > CANDIDATE_MAX_AGE_DAYS * DAY_MS) return null;
  return row.lookups >= 2 ? 1 : 2;
}

export interface OwnWordsInput {
  rows: readonly Stored<LearnerItem>[];
  favorites: readonly FavoriteRow[];
  lookupsIn: boolean;
  now: number;
  cards: ReadonlyMap<string, Card>;
}

/** Item keys of the learner's own words that have no card yet. A word that was left out stays out. */
export function ownCandidates({ rows, favorites, lookupsIn, now, cards }: OwnWordsInput): string[] {
  const cardOf = (itemKey: string): Card | null => cards.get(itemKey) ?? null;
  return rows
    .flatMap((row) => {
      const rank = rankOf({ row, favorites, lookupsIn, now });
      if (rank === null || candidateKeys(row).some((key) => (cardOf(key)?.status ?? 'active') !== 'active')) return [];
      return [{ row, rank }];
    })
    .toSorted((a, b) => a.rank - b.rank || b.row.lastLookupAt - a.row.lastLookupAt || (a.row.id < b.row.id ? -1 : 1))
    .flatMap(({ row }) => recallItems({ row, facts: null, cardOf }).map((item) => item.itemKey))
    .filter((itemKey) => cardOf(itemKey) === null);
}

export interface CourseWord {
  conceptId: string;
  itemKey: string;
  from: { kind: 'topic'; topic: string } | { kind: 'course'; unitId: string };
}

/** Topic words, then the words of the open units. A word of the list is asked for production only. */
export function courseWords({ lang, topics, units }: { lang: Lang; topics: readonly TopicWord[]; units: readonly Unit[] }): CourseWord[] {
  const all: CourseWord[] = [
    ...topics.map((word): CourseWord => ({ conceptId: word.conceptId, itemKey: conceptKey({ conceptId: word.conceptId, lang, direction: 'p' }), from: { kind: 'topic', topic: word.topic } })),
    ...units.flatMap((unit) =>
      unit.vocab.map((conceptId): CourseWord => ({ conceptId, itemKey: conceptKey({ conceptId, lang, direction: 'p' }), from: { kind: 'course', unitId: unit.id } })),
    ),
  ];
  return [...new Map(all.toReversed().map((word) => [word.itemKey, word])).values()].toReversed();
}
