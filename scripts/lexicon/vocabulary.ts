/**
 * Words in the examples that the learner of that band does not know yet. A list for the author to read, not a rule:
 * Turkish endings stand on each other, so "anahtarlarımı" shows up here although "anahtar" is known.
 */
import type { Concept } from '#app/lib/dictionary/contracts';
import { LANGS, type Lang } from '#app/lib/lang';
import { formsOf } from './check.ts';

export interface KnownWords {
  functionWords: Record<Lang, readonly string[]>;
  names: readonly string[];
}

export function wordsIn(text: string, lang: Lang): string[] {
  return text.toLocaleLowerCase(lang).match(/\p{L}+(?:['’]\p{L}+)*/gu) ?? [];
}

function knownIn(concepts: readonly Concept[], lang: Lang, { functionWords, names }: KnownWords): Set<string> {
  const texts = [...concepts.flatMap((concept) => formsOf(concept.words[lang])), ...functionWords[lang], ...names];
  return new Set(texts.flatMap((text) => wordsIn(text, lang)));
}

/** "Berlin'e" is known when Berlin is. */
function isKnown(word: string, known: ReadonlySet<string>): boolean {
  return known.has(word) || known.has(word.replace(/['’].*$/u, ''));
}

export function unknownWords(concepts: readonly Concept[], extra: KnownWords): string[] {
  const bands = [...new Set(concepts.map((concept) => concept.band))];
  return bands.flatMap((band) =>
    LANGS.flatMap((lang) => {
      const known = knownIn(concepts.filter((concept) => concept.band <= band), lang, extra);
      return concepts
        .filter((concept) => concept.band === band)
        .map((concept) => ({ id: concept.id, words: wordsIn(concept.example[lang], lang).filter((word) => !isKnown(word, known)) }))
        .filter(({ words }) => words.length > 0)
        .map(({ id, words }) => lang + ' ' + id + ': ' + words.join(', '));
    }),
  );
}
