import type { Lang } from '#app/lib/lang';
import { normalise } from '#app/lib/tutor/check/normalise';

/**
 * German "ei" for "ie", or the other way round, is the classic spelling mistake and often another verb
 * form (bleiben, blieben). It is no slip of a finger, so such an answer is "not sure".
 */
export function isSwappedEi({ word, want }: { word: string; want: string }): boolean {
  if (word.length !== want.length) return false;
  const at = [...want].findIndex((letter, index) => letter !== word[index]);
  if (at === -1) return false;
  const pair = want.slice(at, at + 2);
  if (pair !== 'ei' && pair !== 'ie') return false;
  return word === want.slice(0, at) + pair[1] + pair[0] + want.slice(at + 2);
}

/** True when the answer differs from the key in swapped "ei" and in nothing else. */
export function hasSwappedEi({ typed, key, lang }: { typed: string; key: string; lang: Lang }): boolean {
  if (lang !== 'de') return false;
  const words = normalise(typed, lang).split(' ');
  const targets = normalise(key, lang).split(' ');
  if (words.length !== targets.length) return false;
  const pairs = words.map((word, index) => ({ word, want: targets[index] ?? '' })).filter(({ word, want }) => word !== want);
  return pairs.length > 0 && pairs.every(isSwappedEi);
}
