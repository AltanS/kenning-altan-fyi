/** "Write it once": whether the learner has written the answer, and else which part of it is different. */
import { lowerCaseFor } from '#app/lib/dictionary/locale-fold';
import type { Lang, Marked } from '#app/lib/lang';
import { normalise } from '#app/lib/tutor/check/normalise';
import { diffAnswer } from '#app/lib/tutor/feedback/diff';

export type WrittenOnce =
  | { kind: 'right' }
  /** `right` is the answer with the different part in ink. What the learner wrote is never marked. */
  | { kind: 'differs'; given: string; right: Marked };

const inked = (text: string): Marked => (text === '' ? '' : `|${text}|`);

/** The full stop belongs to the sentence and not to the word that is marked. */
function inkedWord(word: string): Marked {
  const core = word.replace(/[.?!]+$/u, '');
  return inked(core) + word.slice(core.length);
}

/** For each letter of the word, whether the learner wrote it there. Upper case decides nothing, as in every answer. */
function writtenLetters(typed: string, { word, lang }: { word: string; lang: Lang }): boolean[] {
  const [given, wanted] = [typed, word].map((text) => Array.from(text, (letter) => lowerCaseFor(letter, lang)));
  if (given === undefined || wanted === undefined) return [];
  if (given.length === wanted.length) return wanted.map((letter, at) => letter === given[at]);
  // Letters are missing or too many, so the rest has moved: compare from both ends.
  const missing = wanted.length - given.length;
  const start = wanted.findIndex((letter, at) => letter !== given[at]);
  if (start === -1) return wanted.map(() => true);
  const end = wanted.findLastIndex((letter, at) => letter !== given[at - missing]);
  // In "bot" for "boot" both ends reach over the same o, and one of them is still missing.
  return wanted.map((_, at) => at < start || at > Math.max(end, start + missing - 1));
}

/**
 * "ku|ş|lar" for "kuslar". The whole word when it is another one, because one letter they share by chance says nothing,
 * and when the learner only wrote too much, because then no letter of it differs.
 */
function inkedLetters(typed: string, { word, lang }: { word: string; lang: Lang }): Marked {
  const isWritten = writtenLetters(typed, { word, lang });
  const shared = isWritten.filter(Boolean).length;
  if (shared === isWritten.length || shared < isWritten.length / 2) return inkedWord(word);
  const letters = Array.from(word, (letter, at) => (isWritten[at] === true ? letter : inked(letter)));
  return letters.join('').replaceAll('||', '');
}

/** null for an empty field: there is nothing to say about it. */
export function checkWritten({ typed, right, lang }: { typed: string; right: string; lang: Lang }): WrittenOnce | null {
  const given = typed.trim();
  if (normalise(given, lang) === '') return null;
  if (normalise(given, lang) === normalise(right, lang)) return { kind: 'right' };
  const words = diffAnswer({ typed: given, right, lang });
  if (words.length === 1) return { kind: 'differs', given, right: inkedLetters(given, { word: right, lang }) };
  return {
    kind: 'differs',
    given,
    right: words.map(({ text, isChanged }) => (isChanged ? inkedWord(text) : text)).join(' '),
  };
}
