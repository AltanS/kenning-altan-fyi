/**
 * CONTRACT 1 of 8. Target path in the app: app/lib/lang.ts
 * Owner after the fan-out: lead. No builder edits this file.
 *
 * The four languages, the two explanation languages, and the one way to mark the inked part of
 * target-language text. Every other contract imports from here.
 * app/lib/dictionary/detect-language.ts keeps its names (SERVED_LANGUAGES, LanguageCode) as
 * re-exports of these, so old imports keep working.
 */

/** The served languages, in the order the language bar lists them today. */
export const LANGS = ['en', 'de', 'tr', 'es'] as const;
export type Lang = (typeof LANGS)[number];

/** Rule cards, error tag texts and model notes exist in these two languages only. */
export const EXPLAIN_LANGS = ['en', 'de'] as const;
export type ExplainLang = (typeof EXPLAIN_LANGS)[number];

/** One text in both explanation languages. */
export type Both = Record<ExplainLang, string>;

/**
 * A meaning in the languages a learner may read it in. For course items the content check demands
 * all three languages other than the course language.
 */
export type Gloss = Partial<Record<Lang, string>>;

export type PairKey = `${Lang}-${Lang}`;

export function isLang(value: string): value is Lang {
  return LANGS.some((lang) => lang === value);
}

export function pairKey(from: Lang, to: Lang): PairKey {
  return `${from}-${to}`;
}

/**
 * Target-language text in which bars enclose the inked part, as design/O1 writes it:
 * "okul|a|", "durağ|a|", "ein|en| Kaffee", "|ge|mach|t|", "Ich steh|e| um sieben |auf|."
 * The part between two bars is the ending or the changed part and is drawn inked. The rest is quiet.
 * Text without a bar is valid. An odd number of bars is an error that the content check rejects.
 * Allowed in: rule examples, rule tables, the mix pair of a rule card, form tables of the word list.
 * Never in `accepted` or `wrong` answers, where a bar belongs to the pattern "[a|b]".
 */
export type Marked = string;
export const INK_MARK = '|';

export interface MarkedPart {
  text: string;
  inked: boolean;
}

/** The text as a learner reads and types it. */
export function plain(marked: Marked): string {
  return marked.replaceAll(INK_MARK, '');
}

export function isWellMarked(marked: Marked): boolean {
  return marked.split(INK_MARK).length % 2 === 1;
}

/** "okul|a|" gives [{ okul, quiet }, { a, inked }]. Empty parts are left out. */
export function markedParts(marked: Marked): MarkedPart[] {
  return marked
    .split(INK_MARK)
    .map((text, index) => ({ text, inked: index % 2 === 1 }))
    .filter((part) => part.text !== '');
}
