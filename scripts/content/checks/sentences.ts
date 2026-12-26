/** A sentence bank file: the filters of SPEC 7, and every word in the word list. */
import type { SentenceRow } from '#app/lib/dictionary/contracts';
import { LANGS, type Lang } from '#app/lib/lang';
import { normalise } from '../engine';
import type { Corpus } from '../load';
import { collector, type Finding } from '../report';
import { LICENCES, sentenceProblem, unknownWords } from '../sentences/filters';
import { formsOf, wordSet } from '../words';

function targetRows(corpus: Corpus): { file: string; row: SentenceRow }[] {
  return corpus.sentences.filter((list) => list.isTarget).flatMap(({ file, value }) => value.map((row) => ({ file, row })));
}

export function checkSentenceRows(corpus: Corpus, into: Finding[]): void {
  const seen = new Set<string>();
  for (const { file, row } of targetRows(corpus)) {
    const say = collector('schema', file, into);
    const problem = sentenceProblem(row.text);
    if (problem !== null) say(row.id, `${problem}, drop this row: ${row.text}`);
    for (const origin of [row, ...row.pairs]) {
      if (!LICENCES.some((licence) => licence === origin.licence)) say(row.id, `licence "${origin.licence}" of sentence ${origin.id} is not ${LICENCES.join(' or ')}`);
    }
    const key = `${row.lang} ${normalise(row.text, row.lang)}`;
    if (seen.has(key)) say(row.id, `the same sentence is in the bank twice, drop this row: ${row.text}`);
    seen.add(key);
  }
}

export function checkSentenceWords(corpus: Corpus, into: Finding[]): void {
  const concepts = corpus.concepts.flatMap((list) => list.value);
  const knownByLang = new Map<Lang, Set<string>>(
    LANGS.map((lang) => [lang, wordSet([...concepts.flatMap((concept) => formsOf(concept, lang)), ...(corpus.functionWords[lang] ?? []), ...corpus.names], lang)]),
  );
  for (const { file, row } of targetRows(corpus)) {
    const unknown = unknownWords(row.text, row.lang, knownByLang.get(row.lang) ?? new Set());
    if (unknown.length > 0) collector('vocabulary', file, into)(row.id, `not in the word list: ${unknown.join(', ')}`);
  }
}
