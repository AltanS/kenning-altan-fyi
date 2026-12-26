import type { Lang } from '#app/lib/lang';
import { baseLetters, joinedLetters, normalise, readings, unmarked } from '#app/lib/tutor/check/normalise';
import { spellDigits } from '#app/lib/tutor/check/numbers';
import { isFingerSlip, isOneTypo } from '#app/lib/tutor/check/typo';
import type { Slip } from '#app/lib/tutor/types';

export interface CompareOptions {
  lang: Lang;
  strict: boolean;
  /** True for the recall of one word and for free translation outside Turkish. Never for a drilled form. */
  allowTypo: boolean;
  /** For a whole sentence: only a slip of the fingers passes, else the answer is "not sure". */
  onlyFingerSlips?: boolean;
  knownForms: ReadonlySet<string>;
}

export interface Match {
  slip: Slip | null;
}

/**
 * A mark may be left off, never added: "u" for "ü" is a keyboard, "ü" for "u" is another word.
 * Turkish ı and ü carry vowel harmony: a learner who typed one of ı, ö or ü has the keys, so leaving
 * ı or ü off is then a mistake. A first letter is free both ways, because of the capital "I".
 */
function onlyDropsMarks({ word, raw, lang, hasTurkishVowels }: { word: string; raw: string; lang: Lang; hasTurkishVowels: boolean }): boolean {
  const typed = unmarked(word, lang);
  const base = unmarked(baseLetters(raw, lang), lang);
  const full = unmarked(normalise(raw, lang), lang);
  if (typed.length !== full.length || full.length !== base.length) return typed === base;
  return [...typed].every((letter, index) => {
    const want = full[index] ?? '';
    if (letter === want || (index === 0 && lang === 'tr' && letter === 'ı' && want === 'i')) return true;
    return letter === base[index] && !(hasTurkishVowels && (want === 'ı' || want === 'ü'));
  });
}

/** Letter and typing slips are judged word by word, and only where the word is not another real word. */
function compareWords({ given, key, options, hasTurkishVowels }: { given: string; key: string; options: CompareOptions; hasTurkishVowels: boolean }): Match | null {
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
  const isBase = pairs.every(({ word, raw }) => onlyDropsMarks({ word, raw, lang, hasTurkishVowels }));
  if (isBase) return { slip: 'letter' };
  const [only] = pairs;
  if (!allowTypo || pairs.length !== 1 || only === undefined) return null;
  const passes = options.onlyFingerSlips === true ? isFingerSlip : isOneTypo;
  return passes({ typed: only.word, key: only.want }) ? { slip: 'typo' } : null;
}

/** null when the two differ in more than a tolerated slip. `key` is one expanded answer, as written. */
export function compare({ typed, key, options }: { typed: string; key: string; options: CompareOptions }): Match | null {
  const { lang, strict } = options;
  const target = normalise(key, lang);
  const tries = readings(typed, lang);
  if (tries.includes(target)) return { slip: tries[0] === target ? null : 'mark' };
  const given = tries.at(-1) ?? '';
  // A strict item is about spaces, apostrophes and accents, so only digits are free there.
  if (strict) return spellDigits(given, lang) === spellDigits(target, lang) ? { slip: 'mark' } : null;
  const asWords = (text: string): string => joinedLetters(spellDigits(text, lang), lang);
  if (asWords(given) === asWords(target)) return { slip: 'mark' };
  if (unmarked(given, lang) === unmarked(target, lang)) return { slip: 'mark' };
  // The written key, not the normalised one: German base letters need the umlaut, which normalising spells out.
  const hasTurkishVowels = lang === 'tr' && /[ıöüÖÜ]/u.test(typed);
  return compareWords({ given, key: key.replace(/[.,!?¿¡;:…](?!\d)/gu, ' ').replace(/\s+/gu, ' ').trim(), options, hasTurkishVowels });
}
