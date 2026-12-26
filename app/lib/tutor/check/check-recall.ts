import { compare, type CompareOptions } from '#app/lib/tutor/check/compare';
import { normalise } from '#app/lib/tutor/check/normalise';
import type { CheckRecall, CheckResult, RecallKey } from '#app/lib/tutor/types';

/** What may stand before a word: an article, or "to" before an English verb. */
const LEADING = {
  en: /^(the|a|an|to) (?=.)/u,
  de: /^(der|die|das|ein|eine) (?=.)/u,
  es: /^(el|la|un|una) (?=.)/u,
  tr: /^(bir) (?=.)/u,
} as const;

/** The genders an indefinite article can stand for. A wrong definite article fits none. */
const INDEFINITE = new Map([
  ['ein', 'mn'],
  ['eine', 'f'],
  ['un', 'm'],
  ['una', 'f'],
]);

type ArticleFit = 'right' | 'vague' | 'wrong';

function articleFit({ key, article }: { key: RecallKey; article: string | null }): ArticleFit {
  if (key.article === null || key.gender === null || article === key.article) return 'right';
  if (article === null) return 'vague';
  const genders = INDEFINITE.get(article) ?? '';
  // "un agua" is said, although agua is feminine.
  if (genders === key.gender || (article === 'un' && key.article === 'el')) return 'right';
  return genders.includes(key.gender) ? 'vague' : 'wrong';
}

/** Typed recall of one word. A noun of a gender language is learned with its article. */
export const checkRecall: CheckRecall = (key, typed, { lang, knownForms, nudged }) => {
  const given = normalise(typed, lang);
  if (given === '') return { kind: 'nudge', reason: 'empty' };
  const article = LEADING[lang].exec(given)?.[1] ?? null;
  const word = given.replace(LEADING[lang], '');
  const closest = key.article === null ? key.lemma : `${key.article} ${key.lemma}`;
  const options: CompareOptions = { lang, knownForms, strict: false, allowTypo: true };
  const matchOf = (entry: string) => compare({ typed: word, key: entry, options });
  const isExactly = (entry: string): boolean => matchOf(entry)?.slip === null;
  const correct = (slip: 'mark' | 'letter' | 'typo' | null): CheckResult => ({ kind: 'verdict', verdict: { kind: 'correct', slip }, closest });

  if (key.also.some(isExactly)) return correct(null);
  const match = matchOf(key.lemma);
  if (match === null) {
    if (!nudged && key.near.some(isExactly)) return { kind: 'nudge', reason: 'synonym' };
    return { kind: 'verdict', verdict: { kind: 'miss', errorTag: null }, closest };
  }
  const fit = articleFit({ key, article });
  if (fit === 'right') return correct(match.slip);
  if (fit === 'vague' && !nudged) return { kind: 'nudge', reason: 'article' };
  return { kind: 'verdict', verdict: { kind: 'miss', errorTag: `${lang}.gender.article` }, closest };
};
