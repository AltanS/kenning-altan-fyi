import type { Lang } from '#app/lib/lang';
import { baseLetters, normalise, unmarked } from '#app/lib/tutor/check/normalise';

export interface PhraseQuery {
  /** The pattern an author wrote, see `SceneGoal.phrases` for the two wildcards. */
  phrase: string;
  /** What the learner or the partner said, as written. */
  text: string;
  lang: Lang;
}

interface Word {
  exact: string;
  /** Without dots and accents, so that a keyboard without Turkish letters ticks a goal too. */
  base: string;
}

function wordsOf(text: string, lang: Lang): Word[] {
  const exact = normalise(text, lang).split(' ').filter(Boolean);
  const base = baseLetters(text, lang).split(' ').filter(Boolean);
  return exact.map((word, index) => ({ exact: word, base: unmarked(base[index] ?? word, lang) }));
}

type Part = { kind: 'gap' } | { kind: 'word'; word: Word; anyEnding: boolean };

function partsOf(phrase: string, lang: Lang): Part[] {
  return phrase
    .split(/\s+/u)
    .filter(Boolean)
    .flatMap((written): Part[] => {
      if (written === '*') return [{ kind: 'gap' }];
      const anyEnding = written.endsWith('*');
      const words = wordsOf(anyEnding ? written.slice(0, -1) : written, lang);
      return words.map((word, index) => ({ kind: 'word', word, anyEnding: anyEnding && index === words.length - 1 }));
    });
}

function isWord({ word, anyEnding }: { word: Word; anyEnding: boolean }, said: Word): boolean {
  if (anyEnding) return said.exact.startsWith(word.exact) || said.base.startsWith(word.base);
  return said.exact === word.exact || said.base === word.base;
}

/** True when the parts stand in a row in `said`, beginning at `at`. */
function followsFrom({ said, parts, at }: { said: readonly Word[]; parts: readonly Part[]; at: number }): boolean {
  const [part, ...rest] = parts;
  if (part === undefined) return true;
  const word = said[at];
  if (word === undefined) return false;
  if (part.kind === 'word') return isWord(part, word) && followsFrom({ said, parts: rest, at: at + 1 });
  // A gap takes one word or more.
  return said.slice(at).some((_, taken) => followsFrom({ said, parts: rest, at: at + taken + 1 }));
}

/**
 * Whether a phrase of a scene occurs anywhere in a line. The one matcher for the goals a learner ticks, for the
 * matters that code settles in a talk, and for the content check, so what an author proves is what happens.
 */
export function phraseOccurs({ phrase, text, lang }: PhraseQuery): boolean {
  const said = wordsOf(text, lang);
  const parts = partsOf(phrase, lang);
  return parts.length > 0 && said.some((_, at) => followsFrom({ said, parts, at }));
}
