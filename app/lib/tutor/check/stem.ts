/**
 * Where a word ends to be vocabulary and begins to be grammar. The check and the screen ask here and nowhere else.
 */
import { lowerCaseFor } from '#app/lib/dictionary/locale-fold';
import type { Lang } from '#app/lib/lang';

/** Without a known dictionary form the grammar is in the last letters, as in the check of a typo. */
const ENDING_LENGTH = 2;
const MIN_SHARED = 2;

const sharedLength = (a: readonly string[], b: readonly string[]): number => {
  const end = a.findIndex((letter, index) => letter !== b[index]);
  return end === -1 ? a.length : end;
};

export interface StemInput {
  /** One word of the right answer, without punctuation around it. */
  word: string;
  /** The dictionary form that the exercise prints or asks for. What it shares with the answer is no ending. */
  base: string | null;
  isBaseForm?: (word: string) => boolean;
  lang: Lang;
}

/** How many letters of the word are no ending. */
export function stemLength({ word, base, isBaseForm, lang }: StemInput): number {
  const letters = Array.from(lowerCaseFor(word, lang));
  // A proper noun says itself where its ending begins: "İstanbul'da".
  const apostrophe = letters.findIndex((letter) => letter === "'" || letter === '’');
  if (apostrophe > 0) return apostrophe;
  const shared = base === null ? 0 : sharedLength(Array.from(lowerCaseFor(base, lang)), letters);
  if (shared >= MIN_SHARED) return shared;
  const isListed = isBaseForm !== undefined && (isBaseForm(word) || isBaseForm(lowerCaseFor(word, lang)));
  return isListed ? letters.length : letters.length - ENDING_LENGTH;
}
