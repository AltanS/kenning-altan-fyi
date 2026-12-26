import type { Lexicon } from '#app/lib/dictionary/lexicon';
import type { PageRequest } from '#app/lib/page/request';
import { lineTokens } from '#app/lib/page/tokens';

const MOST_WORDS = 6;

export interface WaitWord {
  conceptId: string;
  word: string;
  answer: string;
}

/** What the word list already knows of a sentence. Something to read while the engine is on its way. */
export function waitWords(lexicon: Lexicon, { text, from, to }: PageRequest): WaitWord[] {
  const found = new Map<string, WaitWord>();
  for (const { word } of lineTokens(text)) {
    const [first] = [...lexicon.words(word, from), ...lexicon.forms(word, from)];
    if (word === '' || first === undefined || found.has(first.concept.id)) continue;
    found.set(first.concept.id, { conceptId: first.concept.id, word, answer: first.concept.words[to].lemma });
  }
  return [...found.values()].slice(0, MOST_WORDS);
}
