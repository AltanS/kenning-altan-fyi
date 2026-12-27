/** Which word a row is about, and the id of the note on that word. The Saved page and the counts (reader-counts.ts) must agree on it. */
import type { Lang } from '#app/lib/lang';
import { favoriteId } from './ports';

export interface WordOfRow {
  lemma: string;
  /** null on rows copied from the old app whose language is not known yet. */
  from: Lang | null;
  to: Lang | null;
}

/** The same word in the same direction, whether it is starred, listed or both. */
export function wordIdentity(row: WordOfRow): string {
  return [row.from ?? '?', row.to ?? '?', row.lemma].join('\u0000');
}

const WORD_NOTE = 'n:';

/** The server takes no longer id. */
const ID_CHARS = 200;

/**
 * One note per word and direction, so writing it again changes the same row on every device. It belongs to the
 * word and not to its star: it stays when the word moves to a list, and it is there again after a new star.
 */
export function wordNoteId({ lemma, from, to }: WordOfRow): string | null {
  if (from === null || to === null) return null;
  const id = `${WORD_NOTE}${favoriteId({ lemma, from, to })}`;
  return id.length > ID_CHARS ? null : id;
}

/** The word of such a note, read from its id: the row of the word can be gone. null for every other note. */
export function wordOfNoteId(id: string): string | null {
  return /^n:f:[a-z]{2}:[a-z]{2}:(?<lemma>.+)$/su.exec(id)?.groups?.lemma ?? null;
}
