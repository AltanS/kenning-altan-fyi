/** A sentence bank file: the filters of SPEC 7, and every word in the word list. */
import type { SentenceRow } from '#app/lib/dictionary/contracts';
import { LANGS, type Lang } from '#app/lib/lang';
import { normalise } from '../engine';
import { wordsOf } from '../items';
import type { Corpus } from '../load';
import { collector, type Finding } from '../report';
import { LICENCES, sentenceProblem } from '../sentences/filters';
import { topicProblem } from '../sentences/topics';
import { formsOf, wordSet } from '../words';
import type { Shown } from './vocabulary';

function targetRows(corpus: Corpus): { file: string; row: SentenceRow }[] {
  return corpus.sentences.filter((list) => list.isTarget).flatMap(({ file, value }) => value.map((row) => ({ file, row })));
}

export function checkSentenceRows(corpus: Corpus, into: Finding[]): void {
  const seen = new Set<string>();
  for (const { file, row } of targetRows(corpus)) {
    const say = collector('schema', file, into);
    const problem = sentenceProblem(row.text) ?? topicProblem(row.text, row.lang);
    if (problem !== null) say(row.id, `${problem}, drop this row: ${row.text}`);
    for (const origin of [row, ...row.pairs]) {
      if (!LICENCES.some((licence) => licence === origin.licence)) say(row.id, `licence "${origin.licence}" of sentence ${origin.id} is not ${LICENCES.join(' or ')}`);
    }
    const key = `${row.lang} ${normalise(row.text, row.lang)}`;
    if (seen.has(key)) say(row.id, `the same sentence is in the bank twice, drop this row: ${row.text}`);
    seen.add(key);
  }
}

export function shownBySentences(corpus: Corpus, into: Finding[]): Shown[] {
  const concepts = corpus.concepts.flatMap((list) => list.value);
  const knownByLang = new Map<Lang, Set<string>>(
    LANGS.map((lang) => [lang, wordSet([...concepts.flatMap((concept) => formsOf(concept, lang)), ...(corpus.functionWords[lang] ?? []), ...corpus.names], lang)]),
  );
  return targetRows(corpus).map(({ file, row }) => ({
    say: collector('vocabulary', file, into),
    id: row.id,
    message: 'not in the word list',
    lang: row.lang,
    known: knownByLang.get(row.lang) ?? new Set(),
    words: wordsOf(row.text),
  }));
}
