/** What is in a content tree per language, against the floors. Counts before checks: the build checks first. */
import { LANGS, type Lang } from '#app/lib/lang';
import { FLOOR, TARGET, lexiconShortfalls, phraseShortfall, sentenceShortfall, unitShortfall, type Shortfall } from './floors';
import type { Corpus } from './load';

function verdict(name: string, shortfalls: readonly Shortfall[]): string {
  const state = shortfalls.every((shortfall) => shortfall.isMet) ? 'at the floor' : 'HIDDEN';
  return `  ${name.padEnd(9)} ${state}: ${shortfalls.map((shortfall) => shortfall.text).join(', ')}`;
}

function languageLines(corpus: Corpus, lang: Lang): string[] {
  const units = corpus.units.map((loaded) => loaded.value).filter((unit) => unit.lang === lang).toSorted((a, b) => a.order - b.order);
  const scenes = corpus.scenes.filter((loaded) => loaded.value.lang === lang).length;
  const concepts = corpus.concepts.flatMap((list) => list.value);
  const rows = corpus.sentences.flatMap((list) => list.value);
  const head = [
    `${lang}: ${corpus.tags.get(lang)?.length ?? 0} tags`,
    verdict('course', [unitShortfall(units)]),
    verdict('sentences', [sentenceShortfall(concepts, rows, lang)]),
    // Scenes never hide a course, and the floor counts only for a language whose talk gate has passed.
    `  scenes    ${scenes} of ${FLOOR.scenes} for talk (${TARGET.scenes} planned)`,
  ];
  return head.concat(units.map((unit) => `    ${unit.id}  ${unit.items.length} items  [${unit.checks.join(', ')}]  ${unit.title.en}`));
}

export function formatList(corpus: Corpus): string[] {
  const concepts = corpus.concepts.flatMap((list) => list.value);
  return LANGS.flatMap((lang) => languageLines(corpus, lang)).concat([
    'word list',
    verdict('lexicon', lexiconShortfalls(concepts)),
    verdict('phrases', [phraseShortfall(corpus.phrases.flatMap((list) => list.value))]),
  ]);
}
