/** The forms of the word list, as the vocabulary check and the sentence bank read them. */
import { plain, type Lang } from '#app/lib/lang';
import type { Concept } from '#app/lib/dictionary/contracts';
import { normalise } from './engine';

export function formsOf(concept: Concept, lang: Lang): string[] {
  const word = concept.words[lang];
  const forms = Object.values(word.forms).map((form) => plain(form));
  return [word.lemma, word.article ?? '', ...forms, ...(word.also ?? []), ...(word.variants ?? [])];
}

/** Every single word of the given texts, normalised. */
export function wordSet(texts: readonly string[], lang: Lang): Set<string> {
  return new Set(texts.flatMap((text) => normalise(text, lang).split(' ')).filter((word) => word !== ''));
}
