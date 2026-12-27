/** Which phrase of a sentence is worth two more examples. The word list decides, never the model. */
import { lowerCaseFor } from '#app/lib/dictionary/locale-fold';
import type { Concept, Word } from '#app/lib/dictionary/contracts';
import type { Lexicon } from '#app/lib/dictionary/lexicon';
import { plain, type Lang } from '#app/lib/lang';

/** What may stand before a word in the list: an article, or "to" before an English verb. */
const LEADING = {
  en: /^(the|a|an|to) (?=.)/iu,
  de: /^(der|die|das|ein|eine) (?=.)/iu,
  es: /^(el|la|los|las|un|una|unos|unas) (?=.)/iu,
  tr: /^(bir) (?=.)/iu,
} as const satisfies Record<Lang, RegExp>;

const MIN_LETTERS = 3;

export interface Phrase {
  text: string;
  meaning: string;
  /** Finds any form of the phrase in a sentence. No g flag. */
  pattern: RegExp;
}

function wordsOf(text: string, lang: Lang): string[] {
  const lowered = lowerCaseFor(text.normalize('NFC'), lang).replaceAll('’', "'");
  return lowered.match(/[\p{L}\p{M}\p{N}]+(?:'[\p{L}\p{M}]+)*/gu) ?? [];
}

/** Every way the list writes this word, each as its words. */
function formsOf(word: Word, lang: Lang): string[][] {
  const written = [word.lemma, ...(word.variants ?? []), ...Object.values(word.forms).map(plain)];
  const all = written.flatMap((form) => [form, form.replace(LEADING[lang], '')]);
  const unique = new Set(all.map((form) => wordsOf(form, lang).join(' ')));
  unique.delete('');
  return [...unique].map((form) => form.split(' '));
}

/** In order, with other words allowed between: "stehe auf" stands in "Ich stehe um sieben auf". */
function standsIn(form: string[], sentence: string[]): boolean {
  let next = 0;
  for (const word of sentence) {
    if (word === form[next]) next += 1;
  }
  return next === form.length;
}

/**
 * The flag "i" knows no Turkish: it pairs I with i and leaves İ and ı alone. So both Turkish pairs are written out,
 * which also lets a capital I stand for either letter.
 */
function letters(word: string, lang: Lang): string {
  const quoted = word.replaceAll("'", "['’]");
  if (lang !== 'tr') return quoted;
  return quoted.replace(/[iı]/g, (letter) => (letter === 'i' ? '[iİ]' : '[ıI]'));
}

/** Whole words by letters and not by \b, which sees a border inside a word at ü or ş. */
function patternOf(forms: string[][], lang: Lang): RegExp {
  const between = '(?!\\p{L})[^.!?]*?(?<!\\p{L})';
  const alternatives = forms
    // The longest first, so that a match shows the whole form.
    .toSorted((a, b) => b.join(' ').length - a.join(' ').length)
    .map((form) => form.map((word) => letters(word, lang)).join(between));
  return new RegExp(`(?<!\\p{L})(?:${alternatives.join('|')})(?!\\p{L})`, 'iu');
}

interface Found {
  concept: Concept;
  forms: string[][];
  isSeveralWords: boolean;
  length: number;
}

/** A fixed phrase before any single word, then the rarest word, then the longest. */
function byWorth(a: Found, b: Found): number {
  if (a.isSeveralWords !== b.isSeveralWords) return a.isSeveralWords ? -1 : 1;
  if (a.isSeveralWords) return b.length - a.length;
  return b.concept.band - a.concept.band || b.length - a.length;
}

function foundIn({ concept, sentence, lang }: { concept: Concept; sentence: string[]; lang: Lang }): Found | null {
  if (concept.pos === 'function') return null;
  const word = concept.words[lang];
  const bare = word.lemma.replace(LEADING[lang], '');
  if (bare.length < MIN_LETTERS) return null;
  const forms = formsOf(word, lang);
  if (!forms.some((form) => standsIn(form, sentence))) return null;
  const isSeveralWords = concept.pos === 'phrase' || bare.includes(' ');
  return { concept, forms, isSeveralWords, length: bare.length };
}

/**
 * Finds a phrase of the learner in another sentence, so that an example which lost it is not shown. A listed word
 * brings its forms. An unlisted one is found as written: a looser match takes "Hausaufgabe" for "Haus".
 */
export function phrasePattern({ phrase, lang, lexicon }: { phrase: string; lang: Lang; lexicon: Lexicon | null }): RegExp {
  const listed = lexicon?.words(phrase, lang)[0]?.concept.words[lang];
  const forms = formsOf(listed ?? { lemma: phrase, forms: {} }, lang);
  if (forms.length === 0) throw new Error('A phrase needs a word.');
  return patternOf(forms, lang);
}

/** The longest fixed phrase of the word list in the sentence, else its rarest content word. null when the list knows none. */
export function findPhrase(opts: {
  concepts: readonly Concept[];
  sentence: string;
  lang: Lang;
  into: Lang;
}): Phrase | null {
  const { concepts, lang, into } = opts;
  const sentence = wordsOf(opts.sentence, lang);
  const best = concepts.flatMap((concept) => foundIn({ concept, sentence, lang }) ?? []).toSorted(byWorth)[0];
  if (best === undefined) return null;
  return {
    text: best.concept.words[lang].lemma,
    meaning: best.concept.words[into].lemma,
    pattern: patternOf(best.forms, lang),
  };
}
