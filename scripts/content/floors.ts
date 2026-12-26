/**
 * F1 4.11: what a language needs before its course, the word list or the sentence bank ship at all.
 * Under the floor a language keeps practice on own words and only loses that part.
 */
import type { Concept, Phrase, SentenceRow } from '#app/lib/dictionary/contracts';
import type { Lang } from '#app/lib/lang';
import { COURSE_FLOOR } from '#app/lib/page/learning';
import type { Unit } from '#app/lib/tutor/types';

export const FLOOR = { ...COURSE_FLOOR, concepts: 800, topics: 6, sentenceShare: 0.6, scenes: 4, phrases: 200 } as const;
export const TARGET = { units: 12, itemsPerUnit: 24, concepts: 1500, topics: 12, sentenceShare: 0.8, scenes: 8, phrases: 200 } as const;

export interface Shortfall {
  isMet: boolean;
  /** "3 of 8 units" and what to add. */
  text: string;
}

function count(label: string, have: number, floor: number, target: number): Shortfall {
  const missing = have < floor ? `, add ${floor - have}` : '';
  return { isMet: have >= floor, text: `${have} of ${floor} ${label} (${target} planned)${missing}` };
}

export function unitShortfall(units: readonly Unit[]): Shortfall {
  const full = units.filter((unit) => unit.items.length >= FLOOR.itemsPerUnit).length;
  return count(`units with ${FLOOR.itemsPerUnit} items or more`, full, FLOOR.units, TARGET.units);
}

export function lexiconShortfalls(concepts: readonly Concept[]): Shortfall[] {
  const topics = new Set(concepts.map((concept) => concept.topic)).size;
  return [count('concepts', concepts.length, FLOOR.concepts, TARGET.concepts), count('topics', topics, FLOOR.topics, TARGET.topics)];
}

/** Under it the word list ships without a phrasebook. */
export function phraseShortfall(phrases: readonly Phrase[]): Shortfall {
  return count('phrases', phrases.length, FLOOR.phrases, TARGET.phrases);
}

/** The share of the word list that has a sentence in this language. */
export function sentenceShortfall(concepts: readonly Concept[], rows: readonly SentenceRow[], lang: Lang): Shortfall {
  const used = new Set(rows.filter((row) => row.lang === lang).flatMap((row) => row.concepts));
  const have = concepts.filter((concept) => used.has(concept.id)).length;
  // An empty word list has no share to meet: the bank cannot be measured, so it does not ship.
  const needed = Math.max(1, Math.ceil(concepts.length * FLOOR.sentenceShare));
  return count('concepts with a sentence', have, needed, Math.ceil(concepts.length * TARGET.sentenceShare));
}
