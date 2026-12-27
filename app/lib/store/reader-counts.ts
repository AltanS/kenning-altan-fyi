/** Rows as a reader counts them. A word is one word, also when it stands on a page and in two lists. */
import { z } from 'zod';

import { OWN_COURSE_KIND } from '#app/lib/own-course/format';
import type { ReviewEvent } from '#app/lib/tutor/types';
import type { RowCollection } from './ports';
import { rowSchemas } from './row-schemas';
import { wordIdentity, wordNoteId } from './word-note-id';

export interface ReaderCounts {
  words: number;
  lists: number;
  /** What stands on the Notes page: notes, and texts that the reader kept as one. */
  notes: number;
  /** Own courses. */
  courses: number;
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

const courseSchema = z.object({ kind: z.literal(OWN_COURSE_KIND) });

export function isCourse(row: AnyKind): boolean {
  return courseSchema.safeParse(row).success;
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

const listNoteSchema = rowSchemas.listItems.pick({ lemma: true, from: true, to: true, note: true });
const ownNoteSchema = rowSchemas.notes.pick({ text: true });

/**
 * One entry of the Notes page. A note can be a row of its own, or stand in the row of a word in a list, and the
 * same text about the same word is one note. Null for a row that is none.
 */
function noteOf({ collection, row }: RowOf): string | null {
  if (collection === 'documents') return `${collection} ${row.id}`;
  if (collection === 'notes') return noteKey({ place: row.id, text: ownNoteSchema.safeParse(row).data?.text ?? '' });
  if (collection !== 'listItems') return null;
  const word = listNoteSchema.safeParse(row).data;
  if (word === undefined || word.note === '') return null;
  return noteKey({ place: wordNoteId(word) ?? wordIdentity(word), text: word.note });
}

function noteKey({ place, text }: { place: string; text: string }): string {
  return JSON.stringify([place, text]);
}

export function countNotes(rows: readonly RowOf[]): number {
  return new Set(rows.flatMap((row) => noteOf(row) ?? [])).size;
}

export function countForReader({ rows, events }: { rows: readonly RowOf[]; events: readonly ReviewEvent[] }): ReaderCounts {
  const numberOf = (wanted: RowCollection): number => rows.filter(({ collection }) => collection === wanted).length;
  const courses = rows.filter(({ row }) => isCourse(row)).length;
  return {
    words: wordsOf(rows).size,
    lists: numberOf('lists'),
    notes: countNotes(rows) - courses,
    courses,
    answers: new Set(events.filter((event) => event.kind === 'answer').map((event) => event.id)).size,
  };
}
