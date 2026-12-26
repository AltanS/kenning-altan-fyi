import { compare, type CompareOptions, type Match } from '#app/lib/tutor/check/compare';
import { normalise, readings } from '#app/lib/tutor/check/normalise';
import { hasSwappedEi } from '#app/lib/tutor/check/spelling';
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
]);

/** The indefinite plural article that says the same as the definite one. German has none. */
const INDEFINITE_PLURAL = new Map([
  ['los', 'unos'],
  ['las', 'unas'],
]);

type Noun = Pick<RecallKey, 'gender' | 'article'>;
type ArticleFit = 'right' | 'vague' | 'wrong';

/** A plural word: Spanish says so by its article, a German "die" word of the list by having no gender. */
function isPlural({ article, gender }: Noun): boolean {
  return article === 'los' || article === 'las' || (article === 'die' && gender === null);
}

function articleFit({ noun, article }: { noun: Noun; article: string | null }): ArticleFit {
  if (noun.article === null || article === noun.article) return 'right';
  if (isPlural(noun)) {
    if (article === null) return 'vague';
    return article === INDEFINITE_PLURAL.get(noun.article) ? 'right' : 'wrong';
  }
  if (noun.gender === null) return 'right';
  if (article === null) return 'vague';
  const genders = INDEFINITE.get(article) ?? '';
  // "un agua" is said, although agua is feminine.
  if (genders === noun.gender || (article === 'un' && noun.article === 'el')) return 'right';
  return genders.includes(noun.gender) ? 'vague' : 'wrong';
}

interface EntryMatch {
  slip: Match['slip'];
  /** The article typed before the word. undefined when it is part of the entry itself, as in "bir şey". */
  article: string | null | undefined;
}

/** The article the answer starts with, in either reading of a Turkish capital "I". */
function articleOf(typed: string, lang: CompareOptions['lang']): string | undefined {
  return readings(typed, lang).flatMap((reading) => LEADING[lang].exec(reading)?.[1] ?? [])[0];
}

/**
 * The answer against one entry of the key: first as both stand, then with the article cut from the answer.
 * The exact entry must always pass, also when it starts like an article. The text goes on as typed,
 * because its capitals and Turkish letters decide how it is read.
 */
function matchEntry({ typed, entry, options }: { typed: string; entry: string; options: CompareOptions }): EntryMatch | null {
  const { lang } = options;
  const whole = compare({ typed, key: entry, options });
  if (whole !== null) return { slip: whole.slip, article: LEADING[lang].test(normalise(entry, lang)) ? undefined : null };
  const article = articleOf(typed, lang);
  if (article === undefined) return null;
  const rest = compare({ typed: typed.trim().replace(/^\S+\s+/u, ''), key: entry, options });
  return rest === null ? null : { slip: rest.slip, article };
}

const withArticle = ({ article, lemma }: Pick<RecallKey, 'article' | 'lemma'>): string => (article === null ? lemma : `${article} ${lemma}`);

/** Typed recall of one word. A noun of a gender language is learned with its article. */
export const checkRecall: CheckRecall = (key, typed, { lang, knownForms, nudged, isBaseForm }) => {
  if (normalise(typed, lang) === '') return { kind: 'nudge', reason: 'empty' };
  const closest = withArticle(key);
  const options: CompareOptions = { lang, knownForms, strict: false, allowTypo: true };
  // What is recalled is a dictionary form, so it has no ending.
  const matchOf = (entry: string): EntryMatch | null => matchEntry({ typed, entry, options: { ...options, base: entry, isBaseForm } });
  // A synonym or a near word counts with a missing accent or dot, never by a typo: that would guess the word.
  const asWritten = (entry: string): EntryMatch | null => {
    const found = matchOf(entry);
    return found === null || found.slip === 'typo' ? null : found;
  };
  const correct = (slip: Match['slip']): CheckResult => ({ kind: 'verdict', verdict: { kind: 'correct', slip }, closest });
  const judged = ({ slip, article, noun, wanted }: EntryMatch & { noun: Noun; wanted: string }): CheckResult => {
    const fit = article === undefined ? 'right' : articleFit({ noun, article });
    if (fit === 'right') return correct(slip);
    if (fit === 'vague' && !nudged) return { kind: 'nudge', reason: 'article' };
    return { kind: 'verdict', verdict: { kind: 'miss', errorTag: `${lang}.gender.article` }, closest: wanted };
  };

  const match = matchOf(key.lemma);
  const [synonym] = key.also.flatMap((entry) => {
    const found = asWritten(entry);
    return found === null ? [] : [{ entry, ...found }];
  });
  if (synonym !== undefined && match?.slip !== null) {
    const noun = key.alsoKeys?.find((known) => known.lemma === synonym.entry);
    if (noun !== undefined) return judged({ ...synonym, noun, wanted: withArticle(noun) });
    // The article of this noun says nothing about its synonym.
    return key.article === null ? correct(synonym.slip) : { kind: 'verdict', verdict: { kind: 'correct', slip: synonym.slip }, closest, isArticleUnchecked: true };
  }
  if (match !== null) return judged({ ...match, noun: key, wanted: closest });
  if (!nudged && key.near.some((entry) => asWritten(entry) !== null)) return { kind: 'nudge', reason: 'synonym' };
  const article = articleOf(typed, lang);
  const rest = article === undefined ? typed : typed.trim().replace(/^\S+\s+/u, '');
  const isUnsure = [key.lemma, ...key.also].some((entry) => hasSwappedEi({ typed, key: entry, lang }) || hasSwappedEi({ typed: rest, key: entry, lang }));
  return { kind: 'verdict', verdict: isUnsure ? { kind: 'not-checked' } : { kind: 'miss', errorTag: null }, closest };
};
