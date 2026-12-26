import { compare, type CompareOptions, type Match } from '#app/lib/tutor/check/compare';
import { normalise } from '#app/lib/tutor/check/normalise';
import type { CheckRecall, CheckResult, RecallKey } from '#app/lib/tutor/types';

/** What may stand before a word: an article, or "to" before an English verb. */
const LEADING = {
  en: /^(the|a|an|to) (?=.)/u,
  de: /^(der|die|das|ein|eine) (?=.)/u,
  es: /^(el|la|los|las|un|una|unos|unas) (?=.)/u,
  tr: /^(bir) (?=.)/u,
} as const;

/** The genders an indefinite article can stand for. A wrong definite article fits none. */
const INDEFINITE = new Map([
  ['ein', 'mn'],
  ['eine', 'f'],
  ['un', 'm'],
  ['una', 'f'],
  ['unos', 'm'],
  ['unas', 'f'],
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

interface EntryMatch {
  slip: Match['slip'];
  /** The article typed before the word. undefined when it is part of the entry itself, as in "bir şey". */
  article: string | null | undefined;
}

/**
 * The answer against one entry of the key: first as both stand, then with the article cut from the answer.
 * The exact entry must always pass, also when it starts like an article.
 */
function matchEntry({ given, entry, options }: { given: string; entry: string; options: CompareOptions }): EntryMatch | null {
  const { lang } = options;
  const whole = compare({ typed: given, key: entry, options });
  if (whole !== null) return { slip: whole.slip, article: LEADING[lang].test(normalise(entry, lang)) ? undefined : null };
  const article = LEADING[lang].exec(given)?.[1];
  if (article === undefined) return null;
  const rest = compare({ typed: given.replace(LEADING[lang], ''), key: entry, options });
  return rest === null ? null : { slip: rest.slip, article };
}

/** Typed recall of one word. A noun of a gender language is learned with its article. */
export const checkRecall: CheckRecall = (key, typed, { lang, knownForms, nudged }) => {
  const given = normalise(typed, lang);
  if (given === '') return { kind: 'nudge', reason: 'empty' };
  const closest = key.article === null ? key.lemma : `${key.article} ${key.lemma}`;
  const options: CompareOptions = { lang, knownForms, strict: false, allowTypo: true };
  const matchOf = (entry: string): EntryMatch | null => matchEntry({ given, entry, options });
  // A synonym or a near word counts with a missing accent or dot, never by a typo: that would guess the word.
  const asWritten = (entry: string): EntryMatch | null => {
    const found = matchOf(entry);
    return found === null || found.slip === 'typo' ? null : found;
  };
  const correct = (slip: Match['slip']): CheckResult => ({ kind: 'verdict', verdict: { kind: 'correct', slip }, closest });

  const match = matchOf(key.lemma);
  const [synonym] = key.also.flatMap((entry) => asWritten(entry) ?? []);
  if (synonym !== undefined && match?.slip !== null) return correct(synonym.slip);
  if (match === null) {
    if (!nudged && key.near.some((entry) => asWritten(entry) !== null)) return { kind: 'nudge', reason: 'synonym' };
    return { kind: 'verdict', verdict: { kind: 'miss', errorTag: null }, closest };
  }
  const fit = match.article === undefined ? 'right' : articleFit({ key, article: match.article });
  if (fit === 'right') return correct(match.slip);
  if (fit === 'vague' && !nudged) return { kind: 'nudge', reason: 'article' };
  return { kind: 'verdict', verdict: { kind: 'miss', errorTag: `${lang}.gender.article` }, closest };
};
