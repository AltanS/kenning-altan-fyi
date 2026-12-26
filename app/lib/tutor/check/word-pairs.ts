import type { Lang } from '#app/lib/lang';
import { normalise } from '#app/lib/tutor/check/normalise';

/** Written apart and written together these are two different words, so the space is not free. */
const PAIRS = {
  en: [['may be', 'maybe'], ['every day', 'everyday'], ['all ready', 'already'], ['in to', 'into']],
  es: [['por que', 'porque'], ['si no', 'sino'], ['tan bien', 'tambien'], ['tan poco', 'tampoco'], ['a parte', 'aparte']],
  // German spaces are never free, and the Turkish particles are strict in the content.
  de: [],
  tr: [],
} as const satisfies Record<Lang, readonly (readonly [string, string])[]>;

/** Without accents, so that "por qué" and "porque" are told apart by the space alone. */
const bare = (text: string, lang: Lang): string => normalise(text, lang).normalize('NFD').replace(/[\p{M}'-]/gu, '');

const countOf = (text: string, word: string): number => text.split(' ').filter((part) => part === word).length;

/** True when the answer is the key except that it takes one word of such a pair for the other. */
export function isWrongPair({ typed, key, lang }: { typed: string; key: string; lang: Lang }): boolean {
  const given = bare(typed, lang);
  const target = bare(key, lang);
  if (given === target || given.replaceAll(' ', '') !== target.replaceAll(' ', '')) return false;
  return PAIRS[lang].some(([, together]) => countOf(given, together) !== countOf(target, together));
}
