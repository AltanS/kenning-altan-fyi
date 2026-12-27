/**
 * A capital in the middle of a sentence on a word that is no name: "Hayır, Ben kalamam." Writers make it in an answer
 * that looks like a sentence of its own and stands in a gap.
 */
import type { Lang } from '#app/lib/lang';
import type { KnownWord } from './known-words';
import type { FormDoubt } from './turkish';

/** After a letter or a comma. After a full stop, a colon or a quotation mark a sentence can begin. */
const CAPITAL_INSIDE = /(?<=[\p{L}\p{N},] )\p{Lu}\p{Ll}*(?![\p{L}'’ʼ-])/gu;
/** Words that can have a capital: for politeness, as a title, as a number that is a noun, and "I". */
const BOTH_WAYS = {
  en: ['i', 'no'],
  de: ['sie', 'ihr', 'ihnen', 'ihre', 'ihren', 'ihrem', 'ihrer', 'ihres', 'du', 'dir', 'dich', 'okay', 'null', 'eins', 'zwei', 'drei', 'vier', 'fünf', 'sechs', 'sieben', 'acht', 'neun', 'zehn', 'elf', 'zwölf'],
  tr: ['bey', 'hanım'],
  es: ['señor', 'señora', 'don', 'doña'],
} as const satisfies Record<Lang, readonly string[]>;

const formsOf = ({ lemma, also, forms }: KnownWord): string[] => [lemma, ...also, ...forms.map((form) => form.replaceAll('|', ''))].filter((form) => !form.includes(' '));

/** The small words of the list: pronouns, adverbs, "and". A noun or a verb can be a name, such as "Rose" or "Will". */
export function smallWords(listed: readonly KnownWord[], lang: Lang): ReadonlySet<string> {
  const lower = (text: string): string => text.toLocaleLowerCase(lang);
  const small = new Set(listed.filter(({ kind }) => kind === 'other').flatMap(formsOf).filter((form) => form === lower(form)));
  for (const word of [...listed.filter(({ kind }) => kind !== 'other').flatMap(formsOf).map(lower), ...BOTH_WAYS[lang]]) small.delete(word);
  return small;
}

export function capitalDoubts(text: string, isSmall: (word: string) => boolean, lang: Lang): FormDoubt[] {
  return [...text.matchAll(CAPITAL_INSIDE)].flatMap(([word]) => {
    const right = word.toLocaleLowerCase(lang);
    return isSmall(right) ? [{ word, right }] : [];
  });
}
