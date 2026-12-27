/**
 * What code knows about the forms of a language, before any model is asked and for nothing: the endings of Turkish,
 * the articles of German and Spanish, and a capital where none belongs. All of it is "probably wrong" and goes to the ruling. Nothing is taken out for it.
 */
import type { Lang } from '#app/lib/lang';
import { capitalDoubts, smallWords } from './capitals';
import { genderDoubts, genderWords } from './gender';
import type { KnownWord } from './known-words';
import { isTurkishVerb, turkishDoubts, turkishWords, type FormDoubt } from './turkish';

export interface FormCheckInput {
  lang: Lang;
  /** The word list, empty while it is not on this device. */
  listed: readonly KnownWord[];
  /** Base words that stand in the course itself, such as its hints. */
  lemmas: readonly string[];
  /** Texts with bars around the part that is taught, which show where an ending begins. */
  barred: readonly string[];
  /** Words that are names, as they are written: "Anna" is not "an" with an ending. */
  names: ReadonlySet<string>;
}

export type FormCheck = (text: string) => FormDoubt[];

/** A capital in the middle of a sentence. Where every noun has one, it only keeps code from looking at a few words more. */
export function namesIn(text: string): Set<string> {
  return new Set([...text.matchAll(/(?<=[\p{Ll},] )\p{Lu}\p{Ll}+/gu)].map(([name]) => name));
}

export function formCheck({ lang, listed, lemmas, barred, names }: FormCheckInput): FormCheck {
  const small = smallWords(listed, lang);
  switch (lang) {
    case 'tr': {
      const words = turkishWords({ listed, lemmas, barred, names });
      const isSmall = (word: string): boolean => small.has(word) || isTurkishVerb(word, words);
      return (text) => [...turkishDoubts(text, words), ...capitalDoubts(text, isSmall, lang)];
    }
    case 'de':
    case 'es': {
      const words = genderWords(listed, lang);
      return (text) => [...genderDoubts(text, words, lang), ...capitalDoubts(text, (word) => small.has(word), lang)];
    }
    case 'en':
      return (text) => capitalDoubts(text, (word) => small.has(word), lang);
  }
}
