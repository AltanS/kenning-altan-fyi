/**
 * The key a word of a device dictionary is stored and found under.
 *
 * CHANGING THE KEY MOVES WORDS OUT OF REACH. The dictionaries that readers imported hold keys made by
 * `normalizeForLanguage`. A change here finds nothing in them until the reader imports the file again.
 */
import { foldForSearch } from './locale-fold';

const WHITESPACE_RUN = /\s+/gu;

/** Marks at the two ends. Inner ones stay: `don't` and `Sankt-Peter` are one word each. */
const SURROUNDING_PUNCTUATION = /^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu;

/** @throws If the language has no fold rules. */
export function normalizeForLanguage(value: string, languageCode: string): string {
  return foldForSearch(value, languageCode).replace(WHITESPACE_RUN, ' ').trim();
}

export interface NormalizedQuery {
  /** Empty when the text holds no letters at all. */
  readonly normalized: string;
  readonly isPhrase: boolean;
}

/** Reads what somebody typed or pasted: the quotes around it and the question mark after it are not the word. */
export function normalizeQuery(raw: string, languageCode: string): NormalizedQuery {
  const trimmedEnds = raw.replace(WHITESPACE_RUN, ' ').trim().replace(SURROUNDING_PUNCTUATION, '');
  const normalized = normalizeForLanguage(trimmedEnds, languageCode);
  const words = normalized.split(' ').filter((piece) => piece.replace(SURROUNDING_PUNCTUATION, '') !== '');
  return { normalized, isPhrase: words.length > 1 };
}
