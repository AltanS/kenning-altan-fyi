/** What has happened to each meaning of the word list, whatever key it was learned under. */
import type { Lang } from '#app/lib/lang';
import type { LearnerItem } from '#app/lib/store/ports';
import { candidateKeys } from '#app/lib/tutor/own-words/recall-items';
import { langOfKey } from '#app/lib/tutor/plan/item-key';
import type { Card } from '#app/lib/tutor/types';

export interface ConceptStates {
  /** The concept a card key stands for, null when it stands for none or for another language. */
  conceptOf: (itemKey: string) => string | null;
  /** Concepts that have a card: none of them is new again. */
  carded: ReadonlySet<string>;
  /** Concepts left out, or known, under any key: they stay out under all of them. */
  leftOut: ReadonlySet<string>;
  /** Concepts that have their second direction. */
  produced: ReadonlySet<string>;
}

export interface ConceptsInput {
  rows: readonly LearnerItem[];
  cards: ReadonlyMap<string, Card>;
  lang: Lang | null;
}

export function conceptStates({ rows, cards, lang }: ConceptsInput): ConceptStates {
  // A key under the word itself says nothing of a concept, the row that holds the word does.
  const ofRow = new Map(rows.flatMap((row) => (row.conceptId === null ? [] : candidateKeys(row).map((key) => [key, row.conceptId] as const))));
  const conceptOf = (itemKey: string): string | null => {
    if (langOfKey(itemKey) !== lang) return null;
    if (!itemKey.startsWith('c:')) return ofRow.get(itemKey) ?? null;
    return itemKey.split(':')[1] ?? null;
  };
  const carded = new Set<string>();
  const leftOut = new Set<string>();
  const produced = new Set<string>();
  for (const card of cards.values()) {
    const concept = conceptOf(card.itemKey);
    if (concept === null) continue;
    carded.add(concept);
    if (card.status !== 'active') leftOut.add(concept);
    if (card.itemKey.endsWith(':p')) produced.add(concept);
  }
  return { conceptOf, carded, leftOut, produced };
}
