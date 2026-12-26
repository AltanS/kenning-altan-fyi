/** Rows as a reader counts them. A word is one word, also when it stands on a page and in two lists. */
import { z } from 'zod';

import type { ReviewEvent } from '#app/lib/tutor/types';
import type { RowCollection } from './ports';

export interface ReaderCounts {
  words: number;
  lists: number;
  /** Notes, and texts that the reader kept as one. */
  notes: number;
  answers: number;
}

/** Any row of the store. What kind it is, its fields say. */
interface AnyKind {
  id: string;
}

export interface RowOf<T extends AnyKind = AnyKind> {
  collection: RowCollection;
  row: T;
}

/** A lookup holds its word as `query`, and everything else that is a word as `lemma`. */
const wordSchema = z.union([z.object({ query: z.string() }).transform((row) => row.query), z.object({ lemma: z.string() }).transform((row) => row.lemma)]);

/** Null for a row that is no word. */
export function wordOf(row: AnyKind): string | null {
  return wordSchema.safeParse(row).data?.trim() ?? null;
}

const practiceWordSchema = z.object({ entryId: z.string() });

/** "Haus" on a page and "ev" in practice are one word to the reader, who typed only one. */
function withoutTwins(rows: readonly RowOf[]): readonly RowOf[] {
  const pageIds = new Set(rows.filter(({ collection }) => collection === 'history').map(({ row }) => row.id));
  return rows.filter(({ collection, row }) => collection !== 'items' || !pageIds.has(practiceWordSchema.safeParse(row).data?.entryId ?? ''));
}

export function wordsOf(rows: readonly RowOf[]): Set<string> {
  return new Set(withoutTwins(rows).flatMap(({ row }) => wordOf(row) ?? []));
}

export function countForReader({ rows, events }: { rows: readonly RowOf[]; events: readonly ReviewEvent[] }): ReaderCounts {
  const numberOf = (wanted: RowCollection): number => rows.filter(({ collection }) => collection === wanted).length;
  return {
    words: wordsOf(rows).size,
    lists: numberOf('lists'),
    notes: numberOf('notes') + numberOf('documents'),
    answers: new Set(events.filter((event) => event.kind === 'answer').map((event) => event.id)).size,
  };
}
