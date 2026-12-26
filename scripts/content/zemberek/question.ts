/**
 * A question form is two words, "geliyor musun": the asked word, then the question particle with the
 * person. A verb stands in the present continuous, any other word as it is, plural for "onlar". The
 * particle follows the vowel of the word before it, which Zemberek does not see when it reads it alone.
 */
import { normalise } from '../engine';
import type { Analysis } from './runner';

export interface QuestionClaim {
  lemma: string;
  /** "Ques,Pres,A2sg" */
  particle: string;
  key: string;
}

const HARMONY = new Map(Object.entries({ a: 'ı', ı: 'ı', e: 'i', i: 'i', o: 'u', u: 'u', ö: 'ü', ü: 'ü', â: 'ı', î: 'i', û: 'u' }));

const fold = (word: string): string => normalise(word, 'tr');

/** The words a claim needs analyses of: those of the key, and the lemma's last word. */
export function questionWords({ lemma, key }: QuestionClaim): string[] {
  return [...spacedWords(key), lemma.split(' ').at(-1) ?? lemma];
}

function spacedWords(key: string): string[] {
  return key.split(/\s+/u).map((word) => word.replace(/^[^\p{L}]+|[^\p{L}]+$/gu, ''));
}

function harmonises(before: string, particle: string): boolean {
  const vowel = [...fold(before)].findLast((letter) => HARMONY.has(letter)) ?? '';
  return fold(particle).slice(1).startsWith(HARMONY.get(vowel) ?? ' ');
}

function isAsked(claim: QuestionClaim, word: string, hits: readonly Analysis[]): boolean {
  const head = claim.lemma.split(' ').at(-1) ?? claim.lemma;
  const isPlural = claim.particle.endsWith('A3pl');
  if (/m[ae]k$/u.test(head)) {
    const wanted = `Verb,Prog1,${isPlural ? 'A3pl' : 'A3sg'}`;
    return hits.some((hit) => fold(hit.lemma) === fold(head) && hit.morphemes === wanted);
  }
  if (!isPlural) return fold(word) === fold(head);
  return hits.some((hit) => fold(hit.lemma) === fold(head) && hit.morphemes.endsWith('A3pl'));
}

export function holdsQuestion(claim: QuestionClaim, hitsOf: (word: string) => readonly Analysis[]): boolean {
  const first = claim.lemma.split(' ').slice(0, -1);
  const words = spacedWords(claim.key);
  const [asked = '', particle = ''] = words.slice(first.length);
  if (words.length !== first.length + 2 || !first.every((word, index) => fold(words[index] ?? '') === fold(word))) return false;
  if (!isAsked(claim, asked, hitsOf(asked)) || !harmonises(asked, particle)) return false;
  return hitsOf(particle).some((hit) => hit.morphemes === claim.particle);
}
