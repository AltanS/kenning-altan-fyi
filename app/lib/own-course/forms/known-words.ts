/** The word list of this device as the code checks of an own course need it: the words of one language with their forms. */
import type { Concept } from '#app/lib/dictionary/contracts';
import type { Lang } from '#app/lib/lang';

export interface KnownWord {
  kind: 'noun' | 'verb' | 'adj' | 'other';
  lemma: string;
  /** Other words for the same thing. */
  also: string[];
  /** As it is said: "el" for "el agua". */
  article: string | null;
  gender: 'm' | 'f' | 'n' | null;
  /** Every form, with bars around what changes: "ekmeğ|i|". */
  forms: string[];
}

const KIND_OF = { noun: 'noun', verb: 'verb', adj: 'adj', adv: 'other', function: 'other', phrase: 'other' } as const satisfies Record<Concept['pos'], KnownWord['kind']>;

export function knownWords(concepts: readonly Concept[], lang: Lang): KnownWord[] {
  return concepts.map(({ pos, words }) => {
    const { lemma, also = [], near = [], article = null, gender = null, forms } = words[lang];
    return { kind: KIND_OF[pos], lemma, also: [...also, ...near], article, gender, forms: Object.values(forms).filter((form) => form !== undefined) };
  });
}
