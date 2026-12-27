/**
 * German and Spanish: an article that a noun of the word list does not take, such as "der Auto" or "la agua". Only
 * the gender is looked at, not the case. A noun that is not in the list, or has two genders there, gets no finding.
 */
import type { Lang } from '#app/lib/lang';
import type { KnownWord } from './known-words';
import type { FormDoubt } from './turkish';

/** What an article can stand before: a gender in the singular, or the plural, which has genders in Spanish only. */
type Sort = 'm' | 'f' | 'n' | 'pl' | 'm.pl' | 'f.pl';

const owned = (ending: string, sorts: Sort[]): [string, Sort[]][] => ['ein', 'kein', 'mein', 'dein', 'sein', 'unser'].map((word) => [`${word}${ending}`, sorts]);

/** In any case: "der" is masculine, and it is feminine in "mit der Frau". Without the genitive, whose nouns the list does not have. */
const GERMAN = new Map<string, Sort[]>([
  ['der', ['m', 'f', 'pl']], ['die', ['f', 'pl']], ['das', ['n']], ['den', ['m', 'pl']], ['dem', ['m', 'n']],
  ['dieser', ['m', 'f', 'pl']], ['diese', ['f', 'pl']], ['dieses', ['m', 'n']], ['diesen', ['m', 'pl']], ['diesem', ['m', 'n']],
  ['jeder', ['m', 'f']], ['jede', ['f']], ['jedes', ['m', 'n']], ['jeden', ['m']], ['jedem', ['m', 'n']],
  ['zum', ['m', 'n']], ['zur', ['f']], ['im', ['m', 'n']], ['am', ['m', 'n']], ['vom', ['m', 'n']], ['beim', ['m', 'n']], ['ins', ['n']], ['ans', ['n']], ['aufs', ['n']],
  ...owned('', ['m', 'n']), ...owned('e', ['f', 'pl']), ...owned('en', ['m', 'pl']), ...owned('em', ['m', 'n']), ...owned('er', ['f', 'pl']),
]);
const SPANISH = new Map<string, Sort[]>([
  ...['el', 'un', 'del', 'al', 'este', 'ese', 'nuestro', 'mucho', 'otro', 'ningún', 'algún'].map((word): [string, Sort[]] => [word, ['m']]),
  ...['la', 'una', 'esta', 'esa', 'nuestra', 'mucha', 'otra', 'ninguna', 'alguna'].map((word): [string, Sort[]] => [word, ['f']]),
  ...['los', 'unos', 'estos', 'esos', 'nuestros', 'muchos', 'otros'].map((word): [string, Sort[]] => [word, ['m.pl']]),
  ...['las', 'unas', 'estas', 'esas', 'nuestras', 'muchas', 'otras'].map((word): [string, Sort[]] => [word, ['f.pl']]),
]);
/** "el agua": a feminine noun with a stressed a at its start has these right before it, and not "la". */
const BEFORE_STRESSED_A = new Set(['el', 'un', 'del', 'al', 'ningún', 'algún']);
const NOT_BEFORE_STRESSED_A = new Set(['la', 'una', 'ninguna', 'alguna']);

/** Here an article is often no article: "der Mann, der Auto fährt", "Ist das Zucker?". */
const STANDS_ALONE = /(?:,|(?<!\p{L})(?:ist|sind|war|waren))\s*$/iu;

interface Noun {
  sorts: Set<Sort>;
  /** As the list has it, with its article. */
  listed: string;
  hasStressedA: boolean;
}

export interface GenderWords {
  articles: ReadonlyMap<string, readonly Sort[]>;
  nouns: ReadonlyMap<string, Noun>;
}

/** German writes a noun with a capital, and that tells it from the same word as a verb. */
const nameOf = (noun: string, lang: Lang): string => (lang === 'de' ? noun : noun.toLowerCase());

export function genderWords(listed: readonly KnownWord[], lang: Lang): GenderWords {
  const nouns = new Map<string, Noun>();
  const add = (text: string, sorts: readonly Sort[], noun: Omit<Noun, 'sorts'>): void => {
    const known = nouns.get(nameOf(text, lang)) ?? { ...noun, sorts: new Set<Sort>() };
    for (const sort of sorts) known.sorts.add(sort);
    nouns.set(nameOf(text, lang), known);
  };
  for (const { kind, lemma, article, gender, forms } of listed) {
    if (kind !== 'noun' || article === null) continue;
    const noun = { listed: `${article} ${lemma}`, hasStressedA: article === 'el' && gender === 'f' };
    // Without a gender the list says that a noun has both, such as "estudiante".
    const genders: ('m' | 'f' | 'n')[] = gender === null ? ['m', 'f'] : [gender];
    // "der Kunde, beim Kunden": some masculine nouns look like their plural in every case but the first.
    const german: Sort[] = gender === 'm' && forms.some((form) => /n\|?$/u.test(form)) ? ['pl', 'm'] : ['pl'];
    const plurals: Sort[] = lang === 'de' ? german : genders.map((one) => (one === 'f' ? 'f.pl' : 'm.pl'));
    const isPluralOnly = article === 'los' || article === 'las';
    add(lemma, isPluralOnly ? plurals : genders, noun);
    for (const form of forms) add(form.replaceAll('|', ''), plurals, noun);
  }
  return { articles: lang === 'de' ? GERMAN : SPANISH, nouns };
}

function fits(article: string, noun: Noun, sorts: readonly Sort[]): boolean {
  if (noun.hasStressedA && BEFORE_STRESSED_A.has(article)) return true;
  if (noun.hasStressedA && NOT_BEFORE_STRESSED_A.has(article)) return false;
  return sorts.some((sort) => noun.sorts.has(sort));
}

export function genderDoubts(text: string, { articles, nouns }: GenderWords, lang: Lang): FormDoubt[] {
  const tokens = [...text.matchAll(/(?<![\p{L}-])\p{L}+(?![\p{L}-])/gu)];
  return tokens.flatMap(({ 0: article, index }, at) => {
    const next = tokens[at + 1];
    const known = next === undefined ? undefined : nouns.get(nameOf(next[0], lang));
    const sorts = articles.get(article.toLowerCase());
    if (next === undefined || known === undefined || sorts === undefined) return [];
    if (text.slice(index + article.length, next.index).trim() !== '') return [];
    if (lang === 'de' && STANDS_ALONE.test(text.slice(0, index))) return [];
    return fits(article.toLowerCase(), known, sorts) ? [] : [{ word: `${article} ${next[0]}`, right: known.listed }];
  });
}
