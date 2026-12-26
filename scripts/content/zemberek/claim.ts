/**
 * Whether a Turkish key is the form that was asked for. The slots speak of nouns and verbs, and three
 * kinds of word do not fit that as written: pronouns (benim), words with a fixed first part (yardım
 * etmek, yatak odası) and lemmas that are already plural (insanlar).
 */
import { normalise } from '../engine';
import type { Analysis } from './runner';

/** A form that must be the right one: the lemma, the accepted morpheme strings, and the key. */
export interface Claim {
  file: string;
  id: string;
  lemma: string;
  wanted: string[];
  /** 'case': only the case ending must match, so "işe" and "işime" both count as the dative of iş. */
  match: 'exact' | 'case';
  key: string;
}

/** Zemberek writes "ilâç" where the word list writes "ilaç": the circumflex is optional in Turkish. */
const fold = (word: string): string => normalise(word, 'tr').replaceAll('â', 'a').replaceAll('î', 'i').replaceAll('û', 'u');
const same = (a: string, b: string): boolean => fold(a) === fold(b);
/** Not wordsOf: "e-posta" is one word to Zemberek. */
const spacedWords = (key: string): string[] => key.split(/\s+/u).map((word) => word.replace(/^[^\p{L}]+|[^\p{L}]+$/gu, ''));

/** The word of the lemma that takes the endings, the last one. */
export function headOfLemma(claim: Claim): string {
  return claim.lemma.split(' ').at(-1) ?? claim.lemma;
}

/** "iş yerine" for the cue "iş": the key goes on from the cue itself, so its last word carries the case. */
function goesOnFromLemma(claim: Claim): boolean {
  if (claim.match !== 'case') return false;
  const words = spacedWords(claim.key);
  const lemma = claim.lemma.split(' ');
  return words.length > lemma.length && lemma.every((word, index) => same(words[index] ?? '', word));
}

/** The word of the key that answers it. A key of more words ("geliyor musun") goes on after it. */
export function formWord(claim: Claim): string {
  if (goesOnFromLemma(claim)) return spacedWords(claim.key).at(-1) ?? '';
  return spacedWords(claim.key)[claim.lemma.split(' ').length - 1] ?? '';
}

function keepsFirstWords(claim: Claim): boolean {
  const first = claim.lemma.split(' ').slice(0, -1);
  const words = spacedWords(claim.key);
  return first.every((word, index) => same(words[index] ?? '', word));
}

interface LemmaKind {
  /** Dictionary words the key may be built on. */
  stems: string[];
  isCompound: boolean;
  isPlural: boolean;
}

function kindOfLemma(claim: Claim, lemmaHits: readonly Analysis[]): LemmaKind {
  const head = headOfLemma(claim);
  const morphemes = new Set(lemmaHits.map((hit) => hit.morphemes));
  // "odası" is "oda" with the possessive that makes the compound.
  const isCompound = claim.lemma.includes(' ') && morphemes.has('Noun,A3sg,P3sg');
  const isPlural = !morphemes.has('Noun,A3sg') && morphemes.has('Noun,A3pl');
  const isPronoun = lemmaHits.some((hit) => hit.morphemes.startsWith('Pron,'));
  const isDerived = isCompound || isPlural || isPronoun;
  return { stems: [head, ...(isDerived ? lemmaHits.map((hit) => hit.lemma) : [])], isCompound, isPlural };
}

/** The morpheme strings one slot string stands for on this kind of word. */
function variants(wanted: string, { isCompound, isPlural }: LemmaKind): string[] {
  const counted = isPlural ? wanted.replace('Noun,A3sg', 'Noun,A3pl') : wanted;
  if (!isCompound) return [counted];
  const [pos = '', number = '', ...rest] = counted.split(',');
  const isPossessed = rest.some((part) => part.startsWith('P'));
  return isPossessed ? [counted] : [counted, [pos, number, 'P3sg', ...rest].join(',')];
}

/** A pronoun carries its person in place of the number: "Pron,A1sg,Gen" answers "Noun,A3sg,Gen". */
function isPronounForm(wanted: string, morphemes: string): boolean {
  const [pos, number, ...rest] = wanted.split(',');
  const found = /^Pron,A[123](sg|pl)(?:,(.*))?$/u.exec(morphemes);
  if (pos !== 'Noun' || found === null) return false;
  const [, count, ending = ''] = found;
  if (rest.length === 0) return ending === '' && (number === 'A3pl' ? count === 'pl' : count === 'sg');
  return ending === rest.join(',');
}

interface Derivation {
  stem: string;
  /** The morphemes that make the word out of its stem, before the noun's own endings. */
  prefix: string;
}

/** "yolculuk" is yolcu with -luk, and "altı" is a number used as a noun: the endings come after that part. */
function derivations(lemmaHits: readonly Analysis[]): Derivation[] {
  return lemmaHits.flatMap(({ lemma, morphemes }) => {
    if (morphemes === 'Num') return [{ stem: lemma, prefix: 'Num,Zero,' }];
    const ending = 'Noun,A3sg';
    return morphemes.endsWith(`,${ending}`) ? [{ stem: lemma, prefix: morphemes.slice(0, -ending.length) }] : [];
  });
}

function isWanted(claim: Claim, morphemes: string, kind: LemmaKind): boolean {
  if (claim.match === 'case') {
    return claim.wanted.some((ending) => /^(?:Noun|Pron),/u.test(morphemes) && morphemes.endsWith(`,${ending}`));
  }
  return claim.wanted.some((wanted) => variants(wanted, kind).includes(morphemes) || isPronounForm(wanted, morphemes));
}

export function holds(claim: Claim, formHits: readonly Analysis[], lemmaHits: readonly Analysis[]): boolean {
  if (!keepsFirstWords(claim)) return false;
  const kind = kindOfLemma(claim, lemmaHits);
  // The last word of "iş yerine" is no form of iş, only its case is asked.
  if (goesOnFromLemma(claim)) return formHits.some((hit) => isWanted(claim, hit.morphemes, kind));
  const made = derivations(lemmaHits);
  return formHits.some(
    (hit) =>
      (kind.stems.some((stem) => same(hit.lemma, stem)) && isWanted(claim, hit.morphemes, kind)) ||
      made.some(({ stem, prefix }) => same(hit.lemma, stem) && hit.morphemes.startsWith(prefix) && isWanted(claim, hit.morphemes.slice(prefix.length), kind)),
  );
}
