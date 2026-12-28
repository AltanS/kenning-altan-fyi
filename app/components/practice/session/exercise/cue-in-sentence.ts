/** Finds the asked meaning in the translated sentence, so that the sentence can point at it. Pure. */

export interface CueParts {
  before: string;
  cue: string;
  after: string;
}

const SPECIAL = /[.*+?^${}()|[\]\\]/gu;

function wholeWord(text: string): RegExp {
  return new RegExp(`(?<![\\p{L}\\p{M}\\d])${text.replace(SPECIAL, '\\$&')}(?![\\p{L}\\p{M}\\d])`, 'iu');
}

/** null when the sentence says it with another form of the word: then nothing is marked. */
export function cueInSentence({ sentence, meaning }: { sentence: string; meaning: string }): CueParts | null {
  // "bad, awful" is two meanings, and the sentence holds one of them.
  const meanings = [meaning, ...meaning.split(/[,;/]/u)].map((part) => part.trim()).filter((part) => part !== '');
  const found = meanings.map((part) => wholeWord(part).exec(sentence)).find((match) => match !== null);
  if (found === undefined) return null;
  const [cue] = found;
  return { before: sentence.slice(0, found.index), cue, after: sentence.slice(found.index + cue.length) };
}
