/**
 * The endings of Turkish, and how each one follows the word before it: the vowels in harmony, d or t, c or ç, and the
 * letter between two vowels. Enough to see that "yüzabilir" has to be "yüzebilir". It is no parser: a word that it
 * cannot take apart gets no finding.
 *
 * An ending is written as grammars write it. A is e or a. I is ı, i, u or ü. D is d or t. C is c or ç. A letter in
 * brackets stands only where it is needed: a consonant after a vowel, a vowel after a consonant.
 */
const BACK = /[aıou]/u;
const ROUND = /[oöuü]/u;
const VOWEL = /[aeıioöuü]/u;
const VOICELESS = /[fstkçşhp]$/u;

/** A word without its endings. */
export interface Stem {
  text: string;
  /** The vowel that the endings follow. It is not always the last letter that one sees: "saat" takes "saatler". */
  vowel: string;
}

/** null: a stem without a vowel, such as the "y" of "yiyor", has nothing that an ending could follow. */
export function stemOf(text: string): Stem | null {
  const vowel = [...text].findLast((letter) => VOWEL.test(letter));
  return vowel === undefined ? null : { text, vowel };
}

/** Where a word stands after an ending, and which endings can come next. */
type Place = 'particle' | 'noun' | 'plural' | 'possessed' | 'theirs' | 'case' | 'ki' | 'verb' | 'negative' | 'tense' | 'future' | 'past' | 'end';

const PERSONS: [string, Place][] = [['(y)Im', 'end'], ['sIn', 'end'], ['(y)Iz', 'end'], ['sInIz', 'end'], ['lAr', 'end'], ['DIr', 'end'], ['DIrlAr', 'end']];
/** "to be" as an ending. */
const BEING: [string, Place][] = [...PERSONS, ['(y)DI', 'past'], ['(y)mIş', 'tense'], ['(y)sA', 'past'], ['(y)ken', 'end']];
const CASES: [string, Place][] = [['(y)I', 'end'], ['(y)A', 'end'], ['DA', 'case'], ['DAn', 'case'], ['(n)In', 'case'], ['(y)lA', 'case'], ...BEING];
const TENSES: [string, Place][] = [
  ['DI', 'past'], ['mIş', 'tense'], ['(y)AcAk', 'tense'], ['(y)AcAğ', 'future'], ['mAlI', 'tense'], ['sA', 'past'], ['mAktA', 'tense'],
  ['(y)AyIm', 'end'], ['(y)AlIm', 'end'], ['sIn', 'end'], ['sInlAr', 'end'], ['(y)In', 'end'], ['(y)InIz', 'end'],
  ['mAk', 'case'], ['mA', 'noun'], ['(y)An', 'noun'], ['DIk', 'noun'], ['DIğ', 'plural'],
  ['(y)Ip', 'end'], ['(y)IncA', 'end'], ['(y)ArAk', 'end'], ['DIkçA', 'end'], ['mAdAn', 'end'],
];

const NEXT = {
  particle: [['mI', 'tense']],
  noun: [['lAr', 'plural'], ['lI', 'noun'], ['sIz', 'noun'], ['lIk', 'noun'], ['lIğ', 'plural'], ['CI', 'noun'], ['CA', 'end'], ['(I)m', 'possessed'], ['(I)n', 'possessed'], ['(s)I', 'theirs'], ['(I)mIz', 'possessed'], ['(I)nIz', 'possessed'], ...CASES],
  plural: [['Im', 'possessed'], ['In', 'possessed'], ['I', 'theirs'], ['ImIz', 'possessed'], ['InIz', 'possessed'], ...CASES],
  possessed: CASES,
  theirs: [['(n)I', 'end'], ['(n)A', 'end'], ['(n)DA', 'case'], ['(n)DAn', 'case'], ['(n)In', 'case'], ['(n)CA', 'end'], ['(y)lA', 'case'], ...BEING],
  case: [['ki', 'ki'], ...BEING],
  ki: [['lAr', 'plural'], ['nI', 'end'], ['nA', 'end'], ['nDA', 'case'], ['nDAn', 'case'], ['nIn', 'case'], ...BEING],
  verb: [['(y)Abil', 'verb'], ['(y)AmA', 'negative'], ['mA', 'negative'], ['Iyor', 'tense'], ['mIyor', 'tense'], ['(y)AmIyor', 'tense'], ['(A)r', 'tense'], ['(I)r', 'tense'], ['mAz', 'tense'], ['(y)AmAz', 'tense'], ...TENSES],
  negative: [['m', 'end'], ['yIz', 'end'], ...TENSES],
  tense: [['cAsInA', 'end'], ...BEING],
  future: [['Im', 'end'], ['Iz', 'end'], ['I', 'theirs'], ['ImIz', 'possessed'], ['InIz', 'possessed']],
  past: [['m', 'end'], ['n', 'end'], ['k', 'end'], ['nIz', 'end'], ['lAr', 'end'], ['ysA', 'end']],
  end: [],
} as const satisfies Record<Place, readonly (readonly [string, Place])[]>;

const LOOSE = { A: '[ae]', I: '[ıiuü]', D: '[dt]', C: '[cç]' } as const;

function looseLetter(letter: string): string {
  return letter === 'A' || letter === 'I' || letter === 'D' || letter === 'C' ? LOOSE[letter] : letter;
}

/** How an ending can look when its vowels, its first letter or its bracket are wrong. */
function looseEnding(ending: string): RegExp {
  const parts = ending.match(/\(.\)|./gu) ?? [];
  return new RegExp(`^${parts.map((part) => (part.length === 1 ? looseLetter(part) : `${looseLetter(part.charAt(1))}?`)).join('')}`, 'u');
}

const LOOSE_ENDINGS = new Map(Object.values(NEXT).flat().map(([ending]) => [ending, looseEnding(ending)]));

/** The stem with an ending as the ending has to be after it. */
function join(stem: Stem, ending: string): Stem {
  let { text, vowel } = stem;
  for (const part of ending.match(/\(.\)|./gu) ?? []) {
    const letter = part.length === 1 ? part : part.charAt(1);
    const isVowel = letter === 'A' || letter === 'I' || VOWEL.test(letter);
    // In brackets: only between two vowels, or only between two consonants.
    if (part.length > 1 && VOWEL.test(text.at(-1) ?? '') === isVowel) continue;
    const said = saidAfter({ text, vowel }, letter);
    text += said;
    if (isVowel) vowel = said;
  }
  return { text, vowel };
}

function saidAfter({ text, vowel }: Stem, letter: string): string {
  switch (letter) {
    case 'A':
      return BACK.test(vowel) ? 'a' : 'e';
    case 'I':
      if (ROUND.test(vowel)) return BACK.test(vowel) ? 'u' : 'ü';
      return BACK.test(vowel) ? 'ı' : 'i';
    case 'D':
      return VOICELESS.test(text) ? 't' : 'd';
    case 'C':
      return VOICELESS.test(text) ? 'ç' : 'c';
    default:
      return letter;
  }
}

/** What stands after a word when these endings follow it. */
export function endingsAfter(stem: Stem, endings: readonly string[]): string {
  return endings.reduce(join, stem).text.slice(stem.text.length);
}

interface Reading {
  word: string;
  /** Endings that had to be put right. */
  faults: number;
}

/** Every way to read the rest of a word as endings, with the word as it has to be. */
function readings(stem: Stem, rest: string, place: Place): Reading[] {
  const here: Reading[] = rest === '' ? [{ word: stem.text, faults: 0 }] : [];
  const longer = NEXT[place].flatMap(([ending, next]) => {
    const found = LOOSE_ENDINGS.get(ending)?.exec(rest)?.[0] ?? '';
    if (found === '') return [];
    const joined = join(stem, ending);
    const isRight = joined.text === stem.text + found;
    return readings(joined, rest.slice(found.length), next).map(({ word, faults }) => ({ word, faults: faults + (isRight ? 0 : 1) }));
  });
  return [...here, ...longer];
}

/** 'particle': the question particle, which is a word of its own and follows the word before it all the same. */
export type StemKind = 'noun' | 'verb' | 'particle';

/** What a word has to be, when its endings can only be read with a fault in them. null: it is right. undefined: nobody knows. */
export function rightWord(stem: Stem, rest: string, kinds: readonly StemKind[]): string | null | undefined {
  const written = stem.text + rest;
  // Of two ways to put it right, the one that changes less.
  const [best] = kinds.flatMap((kind) => readings(stem, rest, kind)).toSorted((a, b) => a.faults - b.faults || Math.abs(a.word.length - written.length) - Math.abs(b.word.length - written.length));
  if (best === undefined) return undefined;
  return best.faults === 0 ? null : best.word;
}
