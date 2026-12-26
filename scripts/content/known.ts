/**
 * Whether a word of a sentence is known (SPEC 5). A listed form is known, and so is any form of a listed
 * word: Turkish and the others say the same word in many shapes (yorgunum is yorgun, Ali'yi is Ali,
 * gegangen is gehen). Zemberek finds the lemmas of Turkish, LanguageTool's tagger those of de, en and es.
 */
import type { Lang } from '#app/lib/lang';
import type { Tagger } from './checks/languagetool';
import { normalise } from './engine';
import type { Morphology } from './zemberek/runner';

export interface LemmaTools {
  morphology: Morphology;
  tagger: Tagger;
}

const TAGGER_CODES = { de: 'de-DE', en: 'en-US', es: 'es' } as const satisfies Record<Exclude<Lang, 'tr'>, string>;

/** Per word, the lemmas it can be a form of. A word without one has none. */
export function lemmasOf(tools: LemmaTools, lang: Lang, words: readonly string[]): Map<string, string[]> {
  const unique = [...new Set(words)];
  if (unique.length === 0) return new Map();
  if (lang === 'tr') {
    return new Map([...tools.morphology.analyse(unique)].map(([word, analyses]) => [word, analyses.map((analysis) => analysis.lemma)]));
  }
  const tagged = tools.tagger(TAGGER_CODES[lang], unique);
  return new Map(unique.map((word, index) => [word, tagged[index] ?? []]));
}

/** Ali'nin, Ali's and, in German, Annas: a listed name with an ending. */
function isNameWithEnding(word: string, names: ReadonlySet<string>, lang: Lang): boolean {
  const stem = /^(.+?)['’]/u.exec(word)?.[1];
  if (stem !== undefined) return names.has(normalise(stem, lang));
  return lang === 'de' && word.endsWith('s') && names.has(normalise(word.slice(0, -1), lang));
}

export interface Question {
  lang: Lang;
  words: readonly string[];
  /** Normalised single words, as wordSet builds them. */
  known: ReadonlySet<string>;
  names: ReadonlySet<string>;
}

/** The words that no listed form and no name explains. Their lemmas decide, so ask for those next. */
export function unlisted({ lang, words, known, names }: Question): string[] {
  return words.filter((word) => !known.has(normalise(word, lang)) && !isNameWithEnding(word, names, lang));
}

/** The words that stay unknown after their lemmas were looked at. */
export function withoutKnownLemma(lang: Lang, words: readonly string[], known: ReadonlySet<string>, lemmas: ReadonlyMap<string, string[]>): string[] {
  // The Spanish tagger says "levantar" for "levantarme", and the word list says "levantarse".
  const listedAs = (lemma: string): string[] => (lang === 'es' ? [lemma, `${lemma}se`] : [lemma]);
  return words.filter((word) => !(lemmas.get(word) ?? []).flatMap(listedAs).some((lemma) => known.has(normalise(lemma, lang))));
}
