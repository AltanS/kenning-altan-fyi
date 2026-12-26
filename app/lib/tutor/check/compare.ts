import type { Lang } from '#app/lib/lang';
import { baseLetters, joinedLetters, normalise, readings, unmarked } from '#app/lib/tutor/check/normalise';
import { spellDigits } from '#app/lib/tutor/check/numbers';
import { isOneTypo } from '#app/lib/tutor/check/typo';
import type { Slip } from '#app/lib/tutor/types';

export interface CompareOptions {
  lang: Lang;
  strict: boolean;
  /** True for the recall of one word and for free translation outside Turkish. Never for a drilled form. */
  allowTypo: boolean;
  knownForms: ReadonlySet<string>;
}

export interface Match {
  slip: Slip | null;
}

/** Letter and typing slips are judged word by word, and only where the word is not another real word. */
function compareWords({ given, key, options }: { given: string; key: string; options: CompareOptions }): Match | null {
  const { lang, allowTypo, knownForms } = options;
  const givenWords = given.split(' ');
  const targets = normalise(key, lang).split(' ');
  if (givenWords.length !== targets.length) return null;
  // The written words carry the German umlauts. A contraction splits into two words, then only the normalised ones line up.
  const written = key.split(' ');
  const keyWords = written.length === targets.length ? written : targets;
  const pairs = givenWords
    .map((word, index) => ({ word, want: targets[index] ?? '', raw: keyWords[index] ?? '' }))
    .filter(({ word, want }) => unmarked(word, lang) !== unmarked(want, lang));
  if (pairs.some(({ word }) => knownForms.has(word))) return null;
  const isBase = pairs.every(({ word, raw }) => unmarked(baseLetters(word, lang), lang) === unmarked(baseLetters(raw, lang), lang));
  if (isBase) return { slip: 'letter' };
  const [only] = pairs;
  if (!allowTypo || pairs.length !== 1 || only === undefined) return null;
  return isOneTypo({ typed: only.word, key: only.want }) ? { slip: 'typo' } : null;
}

/** null when the two differ in more than a tolerated slip. `key` is one expanded answer, as written. */
export function compare({ typed, key, options }: { typed: string; key: string; options: CompareOptions }): Match | null {
  const { lang, strict } = options;
  const target = normalise(key, lang);
  const tries = readings(typed, lang);
  if (tries.includes(target)) return { slip: tries[0] === target ? null : 'mark' };
  const given = tries.at(-1) ?? '';
  if (joinedLetters(given) === joinedLetters(target)) return { slip: 'mark' };
  const asWords = (text: string): string => joinedLetters(spellDigits(text, lang));
  if (asWords(given) === asWords(target)) return { slip: 'mark' };
  if (strict) return null;
  if (unmarked(given, lang) === unmarked(target, lang)) return { slip: 'mark' };
  // The written key, not the normalised one: German base letters need the umlaut, which normalising spells out.
  return compareWords({ given, key: key.replace(/[.,!?¿¡;:…](?!\d)/gu, ' ').replace(/\s+/gu, ' ').trim(), options });
}
