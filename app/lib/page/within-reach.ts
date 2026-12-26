/**
 * Which sentences of the bank a learner can write from one of their words.
 *
 * THE REST OF THE SENTENCE MUST BE SMALL WORDS. The bank finds a sentence by its concepts, and "She can leave
 * tomorrow" came to somebody on the fourth day because of "guten Morgen". So the word itself has to stand in the
 * sentence, in one of its forms, and the others are first words ("I", "is", "where") or names.
 */
import type { Concept } from '#app/lib/dictionary/contracts';
import { plain, type Lang } from '#app/lib/lang';
import { normalise } from '#app/lib/tutor/check/normalise';
import type { BankSentence } from '#app/lib/tutor/today/ports';

export const FIRST_TOPIC = 'first-words';

type ListWord = Concept['words'][Lang];

const tokensOf = (text: string, lang: Lang): string[] => normalise(text, lang).split(' ').filter(Boolean);

/** Without the synonyms: a sentence with "anmachen" does not practise "einschalten". */
const formsOf = (word: ListWord, lang: Lang): string[][] =>
  [word.lemma, ...Object.values(word.forms).map(plain)]
    .map((form) => tokensOf(form, lang))
    .filter((form) => form.length > 0);

function holds(tokens: readonly string[], form: readonly string[]): boolean {
  return tokens.some((_, at) => form.every((token, index) => tokens[at + index] === token));
}

export type IsWithinReach = (lemma: string, sentence: BankSentence) => boolean;

export function createReach(concepts: readonly Concept[], lang: Lang): IsWithinReach {
  // Two concepts can share a lemma ("sein", "sie"), so a lemma holds the forms of all of them.
  const byLemma = new Map<string, string[][]>();
  for (const { words } of concepts) {
    const word = words[lang];
    byLemma.set(word.lemma, [...(byLemma.get(word.lemma) ?? []), ...formsOf(word, lang)]);
  }
  const firstWords = new Set(
    concepts.filter(({ topic }) => topic === FIRST_TOPIC).flatMap(({ words }) => formsOf(words[lang], lang).flat()),
  );
  return (lemma, { target, gloss }) => {
    const forms = byLemma.get(lemma) ?? [];
    const tokens = tokensOf(target, lang);
    if (!forms.some((form) => holds(tokens, form))) return false;
    // A name is the same in both languages.
    const names = new Set(Object.values(gloss).flatMap((text) => tokensOf(text, lang)));
    const own = new Set(forms.flat());
    return tokens.every((token) => own.has(token) || firstWords.has(token) || names.has(token));
  };
}
