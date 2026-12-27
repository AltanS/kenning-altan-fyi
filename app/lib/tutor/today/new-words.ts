/** Which words may be new today, best first, and where each word of the learner came from. */
import { CANDIDATE_MAX_AGE_DAYS, type FavoriteRow, type LearnerItem, type Stored } from '#app/lib/store/ports';
import type { Lang } from '#app/lib/lang';
import { candidateKeys, recallItems } from '#app/lib/tutor/own-words/recall-items';
import type { ConceptStates } from '#app/lib/tutor/today/concepts';
import type { TopicWord } from '#app/lib/tutor/today/ports';
import { conceptKey, learningDay, type Card, type Unit } from '#app/lib/tutor/types';

export function isStarred(row: LearnerItem, favorites: readonly FavoriteRow[]): boolean {
  return favorites.some((favorite) => favorite.lemma === row.lemma && (favorite.from === row.lang || favorite.to === row.lang));
}

export interface OwnWordsInput {
  rows: readonly Stored<LearnerItem>[];
  favorites: readonly FavoriteRow[];
  lookupsIn: boolean;
  now: number;
  cards: ReadonlyMap<string, Card>;
  concepts: ConceptStates;
  /** When the round that runs began, null when none does. A lookup after it gives a word no other place. */
  roundStart?: number | null;
}

type RankInput = Omit<OwnWordsInput, 'rows' | 'concepts'> & { row: LearnerItem };

/** True when a card stands for the word, in either direction. */
function hasOwnCard(row: LearnerItem, cards: ReadonlyMap<string, Card>): boolean {
  return candidateKeys(row).some((key) => cards.has(key));
}

/**
 * The row as it stood when the round began. A word that was there and was looked up since is read as on the day it
 * came: without that lookup it kept its place in the plan, or it was waiting.
 */
function atStart(row: LearnerItem, roundStart: number | null): Pick<LearnerItem, 'lookups' | 'lastLookupAt'> {
  if (roundStart === null || row.lastLookupAt <= roundStart || row.addedAt > roundStart) return row;
  // A lookup counts once a day, so one that came on an earlier day has been counted since.
  const isCounted = learningDay(row.addedAt) < learningDay(roundStart);
  return { lookups: Math.max(1, row.lookups - (isCounted ? 1 : 0)), lastLookupAt: row.addedAt };
}

/**
 * Starred, then looked up twice, then once. null when the row may not enter: too old, or lookups are
 * switched off. Both only hold for a word that never got its turn.
 */
function rankOf({ row, favorites, lookupsIn, now, cards, roundStart = null }: RankInput): number | null {
  if (isStarred(row, favorites)) return 0;
  const rank = atStart(row, roundStart).lookups >= 2 ? 1 : 2;
  if (hasOwnCard(row, cards)) return rank;
  // A line of the tutor was taken by a tap on it, which is no lookup.
  if (!lookupsIn && row.source !== 'tutor') return null;
  const isLookup = row.source === 'looked-up' || row.source === 'opened';
  // In learning days, so that no word leaves the plan in the middle of one.
  return isLookup && learningDay(now) - learningDay(row.lastLookupAt) > CANDIDATE_MAX_AGE_DAYS ? null : rank;
}

/** The meanings the learner's own words stand for. A row that dropped out leaves its course word free. */
export function ownConcepts({ rows, ...rest }: Omit<OwnWordsInput, 'concepts'>): Set<string> {
  return new Set(rows.flatMap((row) => (row.conceptId !== null && rankOf({ row, ...rest }) !== null ? [row.conceptId] : [])));
}

/** A meaning with a card is not new again. Only the second direction of a practised word still joins it. */
function isNewAgain({ row, itemKey, cards, concepts }: { row: LearnerItem; itemKey: string; cards: ReadonlyMap<string, Card>; concepts: ConceptStates }): boolean {
  const { conceptId } = row;
  if (conceptId === null || !concepts.carded.has(conceptId)) return false;
  return !(itemKey.endsWith(':p') && hasOwnCard(row, cards) && !concepts.produced.has(conceptId));
}

/**
 * The newest day first. Within a day the word that came first stays first, so a later lookup waits and takes no
 * place that a word already has.
 */
function byTurn(roundStart: number | null) {
  const dayOf = (row: LearnerItem): number => learningDay(atStart(row, roundStart).lastLookupAt);
  return (a: { row: Stored<LearnerItem>; rank: number }, b: { row: Stored<LearnerItem>; rank: number }): number =>
    a.rank - b.rank || dayOf(b.row) - dayOf(a.row) || a.row.addedAt - b.row.addedAt || (a.row.id < b.row.id ? -1 : 1);
}

/** Item keys of the learner's own words that have no card yet, each once. A word that was left out stays out. */
export function ownCandidates(input: OwnWordsInput): string[] {
  const { rows, cards, concepts, roundStart = null } = input;
  const cardOf = (itemKey: string): Card | null => cards.get(itemKey) ?? null;
  // A left-out meaning stays out under every key. A word without a meaning has only its own keys.
  const isLeftOut = (row: LearnerItem): boolean =>
    (row.conceptId !== null && concepts.leftOut.has(row.conceptId)) || candidateKeys(row).some((key) => (cardOf(key)?.status ?? 'active') !== 'active');
  const itemKeys = rows
    .flatMap((row) => {
      const rank = rankOf({ ...input, row });
      return rank === null || isLeftOut(row) ? [] : [{ row, rank }];
    })
    .toSorted(byTurn(roundStart))
    .flatMap(({ row }) =>
      recallItems({ row, facts: null, cardOf }).flatMap(({ itemKey }) => (cardOf(itemKey) === null && !isNewAgain({ row, itemKey, cards, concepts }) ? [itemKey] : [])),
    );
  // Two rows can hold one concept, then they share its key.
  return [...new Set(itemKeys)];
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
