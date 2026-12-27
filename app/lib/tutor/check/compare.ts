import type { Lang } from '#app/lib/lang';
import { baseLetters, hasTurkishKeyboard, isAllCapitals, joinedLetters, normalise, readings, unmarked } from '#app/lib/tutor/check/normalise';
import { spellDigits } from '#app/lib/tutor/check/numbers';
import { stemLength } from '#app/lib/tutor/check/stem';
import { isSwappedEi } from '#app/lib/tutor/check/spelling';
import { isFingerSlip, isOneTypo } from '#app/lib/tutor/check/typo';
import { isWrongPair } from '#app/lib/tutor/check/word-pairs';
import type { Slip } from '#app/lib/tutor/types';

export interface CompareOptions {
  lang: Lang;
  strict: boolean;
  /** True for the recall of one word and for free translation outside Turkish. Never for a drilled form. */
  allowTypo: boolean;
  /** For a whole sentence: only a slip of the fingers passes, else the answer is "not sure". */
  onlyFingerSlips?: boolean;
  knownForms: ReadonlySet<string>;
  /** The dictionary form behind the key, and the test for one. They say where a word's ending begins, see stem.ts. */
  base?: string | null;
  isBaseForm?: (word: string) => boolean;
}

export interface Match {
  slip: Slip | null;
}

interface LeftOff {
  letter: string;
  /** Its place in the word without apostrophes and hyphens. */
  at: number;
}

/**
 * The marked letters that were left off, when that is all that differs. null for any other difference,
 * a mark that was added included: "u" for "ü" is a keyboard, "ü" for "u" is another word.
 */
function leftOffMarks({ word, raw, lang }: { word: string; raw: string; lang: Lang }): LeftOff[] | null {
  const typed = unmarked(word, lang);
  const base = unmarked(baseLetters(raw, lang), lang);
  const full = unmarked(normalise(raw, lang), lang);
  if (typed.length !== full.length || full.length !== base.length) return typed === base ? [] : null;
  const leftOff: LeftOff[] = [];
  for (const [index, letter] of [...typed].entries()) {
    const want = full[index] ?? '';
    // A first "ı" for "i" is the capital "I" of another keyboard, written small.
    if (letter === want || (index === 0 && lang === 'tr' && letter === 'ı' && want === 'i')) continue;
    if (letter !== base[index]) return null;
    leftOff.push({ letter: want, at: index });
  }
  return leftOff;
}

/**
 * True when the learner had the key for a mark that is missing: a Turkish keyboard has them all, and a
 * typed "ö", "ü" or "ç" proves that letter.
 */
export function couldType({ letter, typed, lang }: { letter: string; typed: string; lang: Lang }): boolean {
  if (lang !== 'tr') return false;
  return hasTurkishKeyboard(typed) || ('öüç'.includes(letter) && typed.toLocaleLowerCase('tr').includes(letter));
}

interface MarksInput {
  word: string;
  raw: string;
  typed: string;
  leftOff: readonly LeftOff[];
  options: CompareOptions;
}

/**
 * Whether the marks that a word lacks are a matter of spelling. Where the learner had no key they always are. With
 * the key they are inside the stem, unless the bare form is another word, and in an ending they are the grammar.
 */
function isSpellingOnly({ word, raw, typed, leftOff, options }: MarksInput): boolean {
  const { lang, base = null, isBaseForm, knownForms } = options;
  const proven = leftOff.filter(({ letter }) => couldType({ letter, typed, lang }));
  if (proven.length === 0) return true;
  const stem = stemLength({ word: raw, base, isBaseForm, lang });
  return !knownForms.has(word) && proven.every(({ at }) => at < stem);
}

interface WordsInput {
  typed: string;
  given: string;
  key: string;
  options: CompareOptions;
}

/** Letter and typing slips are judged word by word. */
function compareWords({ typed, given, key, options }: WordsInput): Match | null {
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
  const marks = pairs.map(({ word, raw }) => leftOffMarks({ word, raw, lang }));
  // A left-off mark is judged before the word list: that the bare form is a word too makes it no miss.
  if (marks.every((leftOff) => leftOff !== null)) {
    const isSpelling = pairs.every(({ word, raw }, index) => isSpellingOnly({ word, raw, typed, leftOff: marks[index] ?? [], options }));
    return isSpelling ? { slip: 'letter' } : null;
  }
  // A typo that makes another real word is no typo.
  if (pairs.some(({ word }) => knownForms.has(word))) return null;
  const [only] = pairs;
  if (!allowTypo || pairs.length !== 1 || only === undefined) return null;
  if (lang === 'de' && isSwappedEi(only)) return null;
  const passes = options.onlyFingerSlips === true ? isFingerSlip : isOneTypo;
  return passes({ typed: only.word, key: only.want }) ? { slip: 'typo' } : null;
}

/** One reading of the typed text against a key it does not equal. */
function compareReading({ typed, given, key, options }: WordsInput): Match | null {
  const { lang, strict } = options;
  const target = normalise(key, lang);
  // A strict item is about spaces, apostrophes and accents, so only digits are free there.
  if (strict) return spellDigits(given, lang) === spellDigits(target, lang) ? { slip: 'mark' } : null;
  if (isWrongPair({ typed: given, key: target, lang })) return null;
  if (joinedLetters(given, lang) === joinedLetters(target, lang)) return { slip: 'mark' };
  const asWords = (text: string): string => joinedLetters(spellDigits(text, lang), lang);
  if (asWords(given) === asWords(target)) return { slip: 'mark' };
  if (unmarked(given, lang) === unmarked(target, lang)) return { slip: 'mark' };
  // The written key, not the normalised one: German base letters need the umlaut, which normalising spells out.
  return compareWords({ typed, given, key: key.replace(/[.,!?¿¡;:…](?!\d)/gu, ' ').replace(/\s+/gu, ' ').trim(), options });
}

/**
 * The reading of a text in capitals that fits the key best: each "I" is read as the key has that letter,
 * so "ALISVERIS" is not held to one reading for the whole word.
 */
function fitDots(plain: string, target: string): string {
  return [...plain].map((letter, index) => (letter === 'ı' && target[index] === 'i' ? 'i' : letter)).join('');
}

/** null when the two differ in more than a tolerated slip. `key` is one expanded answer, as written. */
export function compare({ typed, key, options }: { typed: string; key: string; options: CompareOptions }): Match | null {
  const { lang } = options;
  const target = normalise(key, lang);
  const tries = readings(typed, lang);
  const fitted = isAllCapitals(typed, lang) ? fitDots(tries[0] ?? '', target) : null;
  // All capitals say nothing of the dots. A first "I" for "İ" is another keyboard, and is marked.
  if (fitted === target) return { slip: null };
  if (tries.includes(target)) return { slip: tries[0] === target ? null : 'mark' };
  // In capitals every reading may be what was meant, the closest to the key is asked first.
  const meant = fitted === null ? tries.slice(-1) : [fitted, ...tries.toReversed()];
  for (const given of meant) {
    const match = compareReading({ typed, given, key, options });
    if (match !== null) return match;
  }
  return null;
}
