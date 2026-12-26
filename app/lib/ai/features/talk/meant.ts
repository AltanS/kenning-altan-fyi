/** Whether a learner means a phrase or refuses it: "Ich habe keine Zeit" holds the words of "Ich habe Zeit". */
import { hasNegation, sentencesOf, startsWithNegation } from '#app/lib/ai/features/talk/words';
import type { Lang } from '#app/lib/lang';
import { phraseOccurs, type PhraseQuery } from '#app/lib/tutor/check/phrase';

/** What stands behind these belongs to what stands before: "Ich glaube nicht, dass ich Zeit habe". */
const GOES_ON = '(?!\\s*(?:dass|ob|that|que)\\b)(?![^,;]*\\bzu\\s+\\p{L}+n\\b)';
const MARK = `\\s*[,;:()¿]${GOES_ON}\\s*`;

/** A "no" reaches to the next mark, to a "but", and not back over an "and no" or a "without". */
const BORDER = {
  de: new RegExp(`${MARK}|\\s+(?=(?:aber|sondern|ohne)\\s|und\\s+(?:nicht|kein|ohne))`, 'iu'),
  en: new RegExp(`${MARK}|\\s+(?=(?:but|without)\\s|and\\s+(?:no|not|without)\\s)`, 'iu'),
  es: new RegExp(`${MARK}|\\s+(?=(?:pero|sino|sin)\\s|y\\s+(?:no|sin)\\s)`, 'iu'),
  tr: new RegExp(`${MARK}|\\s+(?=(?:ama|fakat)\\s)`, 'iu'),
} satisfies Record<Lang, RegExp>;

const BUT = /^(?:aber|sondern|but|pero|sino|ama|fakat)\b/iu;

/** "On Saturday, I can't": the mark behind a time or a place ends nothing. */
const FRONTED = /^(?:am|im|um|on|at|in|el|en|a las)\s+[\p{L}\p{N}]+(?:\s+[\p{L}\p{N}]+)?$/iu;

function clausesOf(sentence: string, lang: Lang): string[] {
  const parts = sentence.split(BORDER[lang]).filter((part) => part.trim() !== '');
  const clauses: string[] = [];
  let fronted = '';
  for (const [index, part] of parts.entries()) {
    const next = parts[index + 1];
    const goesOn = next !== undefined && !BUT.test(next) && !startsWithNegation(next, lang);
    if (goesOn && FRONTED.test(part.trim()) && !hasNegation(part, lang)) {
      fronted = `${part} `;
      continue;
    }
    clauses.push(fronted + part);
    fronted = '';
  }
  return clauses;
}

function isMeantIn({ phrase, text, lang }: PhraseQuery): boolean {
  if (!phraseOccurs({ phrase, text, lang })) return false;
  // The author wrote the "no" into the phrase.
  if (hasNegation(phrase, lang)) return true;
  const holding = clausesOf(text, lang).filter((clause) => phraseOccurs({ phrase, text: clause, lang }));
  // A phrase that runs over a mark is in no clause.
  if (holding.length === 0) return !hasNegation(text, lang);
  return holding.some((clause) => !hasNegation(clause, lang));
}

/** Sentence by sentence. The whole line counts only for a phrase that runs over a full stop: "Ja. Ich nehme eins." */
export function isMeant({ phrase, text, lang }: PhraseQuery): boolean {
  const sentences = sentencesOf(text, lang);
  const holding = sentences.filter((sentence) => phraseOccurs({ phrase, text: sentence, lang }));
  if (holding.length === 0) return isMeantIn({ phrase, text, lang });
  return holding.some((sentence) => isMeantIn({ phrase, text: sentence, lang }));
}
