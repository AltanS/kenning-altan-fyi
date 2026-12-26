/**
 * Which meaning a word has in its sentence, as far as the translation of the sentence says it.
 *
 * "Bitte, Ihr Kaffee." is "Here you are, your coffee.", so there "bitte" is not "please". When the translation
 * names none of the meanings, or already the first one, the order of the word list stays.
 */
import type { ListSense, WordAnswer, WordLayer } from '#app/lib/dictionary/contracts';
import { listKey, type Lexicon } from '#app/lib/dictionary/lexicon';
import { plain, type Lang } from '#app/lib/lang';
import { listMeanings } from '#app/lib/page/learner-word';
import { lineTokens } from '#app/lib/page/tokens';

/** The words of a text with one space around each, so that "ill" is not found in "will". */
function wordsOf(text: string, lang: Lang): string {
  const words = lineTokens(text.replaceAll('’', "'"))
    .map(({ word }) => listKey(word, lang))
    .filter((word) => word !== '');
  return ` ${words.join(' ')} `;
}

function has(layer: WordLayer, conceptId: string): boolean {
  return layer.source === 'list' && layer.senses.some((sense) => sense.conceptId === conceptId);
}

/** The layer of this meaning first, and in it the meaning first. */
function withFirst(answer: WordAnswer, conceptId: string): WordAnswer {
  const layer = answer.layers.find((candidate) => has(candidate, conceptId));
  if (layer?.source !== 'list') return answer;
  const isOther = (sense: ListSense): number => Number(sense.conceptId !== conceptId);
  const senses = layer.senses.toSorted((a, b) => isOther(a) - isOther(b));
  return { ...answer, layers: [{ ...layer, senses }, ...answer.layers.filter((other) => other !== layer)] };
}

export interface SentenceClue {
  /** The translation of the sentence, null when there is none. */
  translation: string | null;
  lexicon: Lexicon | null;
}

export function byItsSentence(answer: WordAnswer, { translation, lexicon }: SentenceClue): WordAnswer {
  if (translation === null || lexicon === null) return answer;
  const { into } = answer;
  const said = wordsOf(translation, into);
  const isSaid = ({ conceptId }: Pick<ListSense, 'conceptId'>): boolean => {
    const word = lexicon.concept(conceptId)?.words[into];
    if (word === undefined) return false;
    const { lemma, also = [], variants = [], forms } = word;
    const names = [lemma, ...also, ...variants, ...Object.values(forms).map(plain)];
    return names.some((name) => said.includes(wordsOf(name, into)));
  };
  // The first one that is said, and the meanings stand in the order of the list.
  const meaning = listMeanings(answer).find(isSaid);
  return meaning === undefined ? answer : withFirst(answer, meaning.conceptId);
}
