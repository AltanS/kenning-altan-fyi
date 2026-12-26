/**
 * A word that the learner knew and spelled with another letter: which letter it is, and where it stands.
 * It says something only when the difference is no grammar, so an ending that is another one is not a letter here.
 */
import { lowerCaseFor } from '#app/lib/dictionary/locale-fold';
import type { Lang, Marked } from '#app/lib/lang';
import { baseLetters, normalise, unmarked } from '#app/lib/tutor/check/normalise';

/** `right` is empty for a letter too many, `given` for a missing one. Two swapped letters are one pair. */
export interface LetterPair {
  right: string;
  given: string;
}

export interface LetterSlip {
  /** The right answer with the different letters in ink. What the learner wrote is never marked. */
  right: Marked;
  letters: LetterPair[];
}

export interface LetterSlipInput {
  typed: string;
  right: string;
  lang: Lang;
  /** The dictionary form that the exercise prints. What it shares with the answer is no ending. */
  base: string | null;
  isBaseForm: (word: string) => boolean;
  /** Normalised. A slip that makes another word is another word. */
  knownForms: ReadonlySet<string>;
}

interface Edit extends LetterPair {
  /** The place in the right word. */
  at: number;
}

const MAX_EDITS = 3;
/** An answer take a known dictionary form: the grammar is in the last letters, as in the check of a typo. */
const ENDING_LENGTH = 2;
const MIN_SHARED = 2;
const NO_LETTERS = /^\P{L}+|\P{L}+$/gu;

const isAccent = ({ given, right }: LetterPair, lang: Lang): boolean => unmarked(given, lang) === unmarked(right, lang);
/** "u" for "ü". Which keyboard it was does not matter. */
const isMark = ({ given, right }: LetterPair, lang: Lang): boolean =>
  isAccent({ given, right }, lang) || baseLetters(given, lang) === baseLetters(right, lang);
const others = (edits: readonly Edit[], lang: Lang): number => edits.filter((edit) => !isMark(edit, lang)).length;

/** The shortest way from the one word to the other, through marks where it can. null when it is longer than `left`. */
function editsBetween(
  given: readonly string[],
  right: readonly string[],
  { at, left, lang }: { at: number; left: number; lang: Lang },
): Edit[] | null {
  const [typed, typedNext] = given;
  const [wanted, wantedNext] = right;
  if (typed === undefined && wanted === undefined) return [];
  if (typed === wanted) return editsBetween(given.slice(1), right.slice(1), { at: at + 1, left, lang });
  if (left === 0) return null;
  const take = (typedCount: number, wantedCount: number): Edit[] | null => {
    const [typedRest, wantedRest] = [given.slice(typedCount), right.slice(wantedCount)];
    const rest = editsBetween(typedRest, wantedRest, { at: at + wantedCount, left: left - 1, lang });
    const pair = { right: right.slice(0, wantedCount).join(''), given: given.slice(0, typedCount).join('') };
    return rest === null ? null : [{ at, ...pair }, ...rest];
  };
  const isSwap = wanted !== undefined && typed !== undefined && typed === wantedNext && typedNext === wanted;
  const ways = [
    isSwap ? take(2, 2) : null,
    typed === undefined || wanted === undefined ? null : take(1, 1),
    wanted === undefined ? null : take(0, 1),
    typed === undefined ? null : take(1, 0),
  ].filter((way) => way !== null);
  return ways.toSorted((a, b) => others(a, lang) - others(b, lang) || a.length - b.length)[0] ?? null;
}

const sharedLength = (a: readonly string[], b: readonly string[]): number => {
  const end = a.findIndex((letter, index) => letter !== b[index]);
  return end === -1 ? a.length : end;
};

/** The one word that is different. An accent alone makes no word different, as in every answer. */
function differentWord({ typed, right, lang }: LetterSlipInput) {
  const words = right.split(' ');
  const given = typed.trim().split(/\s+/u);
  if (given.length !== words.length) return null;
  const bare = (text: string): string => unmarked(normalise(text, lang), lang);
  const [first, second] = words.flatMap((word, index) =>
    bare(word) === bare(given[index] ?? '') ? [] : [{ index, word, given: given[index] ?? '' }],
  );
  return first === undefined || second !== undefined ? null : { ...first, words };
}

/** How many letters of the word are no ending. */
function stemLength(word: string, { base, isBaseForm, lang }: LetterSlipInput): number {
  const letters = Array.from(lowerCaseFor(word, lang));
  const shared = base === null ? 0 : sharedLength(Array.from(lowerCaseFor(base, lang)), letters);
  if (shared >= MIN_SHARED) return shared;
  return isBaseForm(word) || isBaseForm(lowerCaseFor(word, lang)) ? letters.length : letters.length - ENDING_LENGTH;
}

/** null when it is more than a slip in the spelling: another word, another ending, or more than one word. */
export function letterSlip(input: LetterSlipInput): LetterSlip | null {
  const { lang, knownForms } = input;
  const different = differentWord(input);
  if (different === null) return null;
  const word = different.word.replace(NO_LETTERS, '');
  const [given, right] = [different.given.replace(NO_LETTERS, ''), word].map((text) =>
    Array.from(text.normalize('NFC'), (letter) => lowerCaseFor(letter, lang)),
  );
  if (given === undefined || right === undefined) return null;
  const edits = editsBetween(given, right, { at: 0, left: MAX_EDITS, lang });
  if (edits === null) return null;

  // One other letter is a slip, two make another word.
  const otherLetters = others(edits, lang);
  if (otherLetters > 1 || (otherLetters === 1 && right.length <= MIN_SHARED)) return null;
  if (otherLetters === 1 && knownForms.has(normalise(different.given, lang))) return null;

  const stem = stemLength(word, input);
  const isInStem = ({ at, given: extra, right: wanted }: Edit): boolean =>
    // "kitapplar": the letter too many is the last one of the stem, written twice.
    at + Array.from(wanted).length <= stem && (at < stem || extra === right[at - 1]);
  if (!edits.filter((edit) => !isAccent(edit, lang)).every(isInStem)) return null;

  const inked = new Set(edits.flatMap((edit) => Array.from(edit.right, (_, index) => edit.at + index)));
  const marked = Array.from(word, (letter, index) => (inked.has(index) ? `|${letter}|` : letter)).join('');
  const { words, index: place } = different;
  return {
    right: words
      .with(
        place,
        different.word.replace(word, () => marked.replaceAll('||', '')),
      )
      .join(' '),
    letters: edits.map(({ right: wanted, given: typed }) => ({ right: wanted, given: typed })),
  };
}
