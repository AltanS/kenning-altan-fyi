import { lowerCaseFor } from '#app/lib/dictionary/locale-fold';
import type { Lang } from '#app/lib/lang';
import type { EntryRow } from '#app/lib/store/ports';

/** The answer of an entry, also when it came from the reader's own dictionary file. */
export function answerOf({ translation, local }: Pick<EntryRow, 'translation' | 'local'>): string | null {
  return translation ?? local?.translationSnapshot ?? null;
}

/** Rows of the old app name no kind. One word without a space was a word there too. */
export function isWordEntry({ kind, query }: Pick<EntryRow, 'kind' | 'query'>): boolean {
  return kind === undefined ? !/\s/u.test(query.trim()) : kind === 'word';
}

function holds(text: string, needle: string, lang: Lang): boolean {
  return lowerCaseFor(text.normalize('NFC'), lang).includes(lowerCaseFor(needle.normalize('NFC'), lang));
}

export interface EntrySearch {
  search: string;
  /** The reader's own line on the entry. */
  note: string | null;
}

/**
 * Finds in both texts, each by the rules of its own language, so a Turkish "I" finds "ı". A note can be in either.
 */
export function matchesEntry(
  entry: Pick<EntryRow, 'query' | 'from' | 'to' | 'translation' | 'local'>,
  { search, note }: EntrySearch,
): boolean {
  const needle = search.trim();
  if (needle === '' || holds(entry.query, needle, entry.from) || holds(answerOf(entry) ?? '', needle, entry.to)) {
    return true;
  }
  return note !== null && [entry.from, entry.to].some((lang) => holds(note, needle, lang));
}
