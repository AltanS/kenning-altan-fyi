import type { Lang } from '#app/lib/lang';

/** The two ways to speak to one person. null where the language has only one. */
export const ADDRESS = {
  de: { informal: 'du', formal: 'Sie' },
  tr: { informal: 'sen', formal: 'siz' },
  es: { informal: 'tú', formal: 'usted' },
  en: null,
} satisfies Record<Lang, { informal: string; formal: string } | null>;

/**
 * English has one "you". When a sentence goes through English, du and Sie, sen and siz can change places,
 * and the answer looks right. The engine says so for a new answer. For an answer the page kept, the English
 * step is all there is to read it from.
 */
const SPEAKS_TO_SOMEBODY = /\b(?:you|your|yours|please)\b|!/iu;

export function addressesPerson(english: string): boolean {
  return SPEAKS_TO_SOMEBODY.test(english);
}
