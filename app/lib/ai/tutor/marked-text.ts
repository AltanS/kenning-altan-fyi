/**
 * The notation of the rule cards, for every text of the tutor: words of the learned language in braces, the part to
 * look at between bars. A model writes plain quotes, and code turns them into braces.
 */
const MARK_SIGNS = /[{}|]/gu;

/** The text without the notation, as a prompt and a list of lines want it. */
export const unmarked = (text: string): string => text.replaceAll(MARK_SIGNS, '');

/**
 * A pair of quotes around at least one sign. A quote between two letters is an apostrophe, and opens or closes
 * nothing. A quote in brackets is a meaning, which is not in the learned language, so it stays as it is.
 */
const QUOTED =
  /(?<![\p{L}\p{N}(])(?:"([^"\n]+)"|“([^”\n]+)”|„([^“”\n]+)[“”]|«([^»\n]+)»|‘([^‘’\n]+(?:’\p{L}[^‘’\n]*)*)’|'((?:[^'\n]|'(?=\p{L}))+)')(?![\p{L}\p{N}])/gu;

export function quotedToBraces(text: string): string {
  return unmarked(text).replaceAll(QUOTED, (...found: string[]) => '{' + found.slice(1, 7).find(Boolean) + '}');
}

/** The other way, for the earlier answers that go back to a model: it must not learn the braces. */
export const bracesToQuotes = (text: string): string => text.replaceAll(/[{}]/gu, '"').replaceAll('|', '');
