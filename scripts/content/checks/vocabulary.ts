/**
 * Every word of a right sentence is known for its unit (SPEC 5): the word list up to the unit's band,
 * the function words, the unit's and earlier units' new concepts, and the names.
 */
import { plain, type Lang } from '#app/lib/lang';
import type { Unit } from '#app/lib/tutor/types';
import type { Concept } from '../../../content/schema';
import { normalise } from '../engine';
import { rightSentences, wordsOf } from '../items';
import type { Corpus, Loaded } from '../load';
import { collector, type Finding } from '../report';

function bandFor(order: number): number {
  return order <= 4 ? 1 : order <= 8 ? 2 : 3;
}

function formsOf(concept: Concept, lang: Lang): string[] {
  const word = concept.words[lang];
  return [word.lemma, word.article ?? '', ...Object.values(word.forms).map((form) => plain(form ?? '')), ...(word.also ?? []), ...(word.variants ?? [])];
}

function knownFor(corpus: Corpus, unit: Unit): Set<string> {
  const earlier = corpus.units.map((loaded) => loaded.value).filter((other) => other.lang === unit.lang && other.order <= unit.order);
  const taught = new Set(earlier.flatMap((other) => other.vocab));
  const concepts = corpus.concepts.flatMap((list) => list.value).filter((concept) => concept.band <= bandFor(unit.order) || taught.has(concept.id));
  const texts = [...concepts.flatMap((concept) => formsOf(concept, unit.lang)), ...(corpus.functionWords[unit.lang] ?? []), ...corpus.names];
  return new Set(texts.flatMap((text) => normalise(text, unit.lang).split(' ')));
}

function checkOne(corpus: Corpus, { file, value: unit }: Loaded<Unit>, into: Finding[]): void {
  const say = collector('vocabulary', file, into);
  const known = knownFor(corpus, unit);
  for (const item of unit.items) {
    const sentences = item.type === 'form' ? [] : rightSentences(item, unit.lang);
    const unknown = new Set(sentences.flatMap(wordsOf).filter((word) => !known.has(normalise(word, unit.lang))));
    if (unknown.size > 0) say(item.id, `not known for this unit: ${[...unknown].join(', ')}`);
  }
}

export function checkVocabulary(corpus: Corpus, into: Finding[]): void {
  for (const unit of corpus.units.filter((loaded) => loaded.isTarget)) checkOne(corpus, unit, into);
}
