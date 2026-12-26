/** The filters of SPEC 7. The bank script keeps the rows that pass, and `content check` holds a bank file to them. */
import type { Lang } from '#app/lib/lang';
import { normalise } from '../engine';
import { wordsOf } from '../items';

export const MIN_WORDS = 3;
export const MAX_WORDS = 10;
export const LICENCES = ['CC BY 2.0 FR', 'CC0 1.0'] as const;

/** Why a sentence is out, or null. Names of living people cannot be told by a rule, a reader drops those. */
export function sentenceProblem(text: string): string | null {
  const count = wordsOf(text).length;
  if (count < MIN_WORDS || count > MAX_WORDS) return `${count} words, ${MIN_WORDS} to ${MAX_WORDS} are allowed`;
  if (!/^[¿¡"'„“«(]*\p{Lu}/u.test(text)) return 'it does not start with a capital';
  if (!/[.!?]["'“”»)]*$/u.test(text)) return 'it has no final mark';
  // In Tatoeba these are mostly shouts and idioms ("Run for it!"), few of them for a first lesson.
  if (text.includes('!')) return 'it is an exclamation';
  return null;
}

export function unknownWords(text: string, lang: Lang, known: ReadonlySet<string>): string[] {
  return wordsOf(text).filter((word) => !normalise(word, lang).split(' ').every((part) => known.has(part)));
}
