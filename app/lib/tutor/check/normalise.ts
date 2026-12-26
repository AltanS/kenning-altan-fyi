import { lowerCaseFor } from '#app/lib/dictionary/locale-fold';
import type { Lang } from '#app/lib/lang';

const EN_FULL: readonly (readonly [RegExp, string])[] = [
  [/\bcan't\b|\bcannot\b/gu, 'can not'],
  [/\bwon't\b/gu, 'will not'],
  [/n't\b/gu, ' not'],
  [/\bi'm\b/gu, 'i am'],
  [/'re\b/gu, ' are'],
  [/'ve\b/gu, ' have'],
  [/'ll\b/gu, ' will'],
];

/** Everything that is free in every language. German digraphs come later, so base letters can be read first. */
function clean(text: string, lang: Lang): string {
  const stripped = text
    .normalize('NFC')
    .replace(/[’‘ʼ´`]/gu, "'")
    .replace(/[„“”"«»]/gu, '')
    .replace(/[¿¡!?…;:]/gu, ' ')
    .replace(/[.,](?!\d)/gu, ' ')
    .replace(/\s+/gu, ' ')
    .trim();
  return lowerCaseFor(stripped, lang);
}

function spellOut(cleaned: string, lang: Lang): string {
  if (lang === 'de') return cleaned.replaceAll('ä', 'ae').replaceAll('ö', 'oe').replaceAll('ü', 'ue').replaceAll('ß', 'ss');
  if (lang === 'en') return EN_FULL.reduce((out, [short, full]) => out.replace(short, full), cleaned);
  return cleaned;
}

/** Free differences only: Unicode form, spaces, quotes, end marks, case by language, German ae/oe/ue/ss, English short forms. */
export function normalise(text: string, lang: Lang): string {
  return spellOut(clean(text, lang), lang);
}

/** The forms that stop a slip from turning into another real word, ready for `CheckContext.knownForms`. */
export function toKnownForms(forms: Iterable<string>, lang: Lang): Set<string> {
  return new Set([...forms].map((form) => normalise(form, lang)));
}

const BASE_LETTERS = {
  en: [],
  de: [['ä', 'a'], ['ö', 'o'], ['ü', 'u']],
  es: [['ñ', 'n']],
  tr: [['ı', 'i'], ['ç', 'c'], ['ğ', 'g'], ['ö', 'o'], ['ş', 's'], ['ü', 'u']],
} as const satisfies Record<Lang, readonly (readonly [string, string])[]>;

/**
 * The text with each marked letter written as its base letter. It replaces the letter itself and never
 * a digraph, so German "neue" keeps its "ue" and "neu" does not pass for it.
 */
export function baseLetters(text: string, lang: Lang): string {
  const flat = BASE_LETTERS[lang].reduce<string>((out, [from, to]) => out.replaceAll(from, to), clean(text, lang));
  return spellOut(flat, lang);
}

/** Accents, apostrophes, hyphens and (outside German) spaces. They decide nothing unless the item is strict. Takes normalised text. */
export function unmarked(text: string, lang: Lang): string {
  const spelled =
    lang === 'en'
      ? text
          .replace(/\b(do|does|did|is|are|was|were|has|have|had|could|would|should)nt\b/gu, '$1 not')
          .replace(/\bcant\b/gu, 'can not')
          .replace(/\bim\b/gu, 'i am')
      : text;
  return joinedLetters(spelled, lang).normalize('NFD').replace(ACCENTS[lang], '$1').normalize('NFC');
}

/**
 * Acute, grave and circumflex say nothing about which letter it is, in any language (café, dükkân).
 * The marks that make another letter (ä, ñ, ç, ğ, ş) stay. Spanish ü is such an accent too.
 */
const ACCENTS = {
  en: /(\p{L})[\u0300-\u0302]/gu,
  de: /(\p{L})[\u0300-\u0302]/gu,
  es: /([aeiou])[\u0300-\u0302\u0308]/gu,
  tr: /(\p{L})[\u0300-\u0302]/gu,
} as const satisfies Record<Lang, RegExp>;

/** Apostrophes, hyphens and spaces. In German a space is grammar (aufstehen), so it stays. */
export function joinedLetters(text: string, lang: Lang): string {
  return text.replace(lang === 'de' ? /['-]/gu : /['\s-]/gu, '');
}

/** A Turkish text written all in capitals. Its "I" says nothing about the dot. */
export function isAllCapitals(typed: string, lang: Lang): boolean {
  return lang === 'tr' && /I/u.test(typed) && !/\p{Ll}/u.test(typed);
}

/**
 * Turkish: another keyboard writes "i" in capitals as "I". A first "I", and every "I" of a text all in
 * capitals, is read both ways. The first reading is the text as typed, the second has the dots.
 */
export function readings(typed: string, lang: Lang): string[] {
  const plain = normalise(typed, lang);
  if (lang !== 'tr') return [plain];
  const capitals = isAllCapitals(typed, lang) ? /I/gu : /(?<=^|\s)I(?=\p{Ll})/gu;
  const dotted = normalise(typed.replace(capitals, 'İ'), lang);
  return dotted === plain ? [plain] : [plain, dotted];
}

/** Only ı, ş, ğ and İ prove a Turkish keyboard. German and French ones have ö, ü and ç. */
export function hasTurkishKeyboard(typed: string): boolean {
  return /[ışğİŞĞ]/u.test(typed);
}
