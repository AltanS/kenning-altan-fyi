import type { Lang } from '#app/lib/lang';

/** The letters a phone or laptop keyboard of another language does not have. */
export const LETTERS = {
  en: [],
  de: ['ä', 'ö', 'ü', 'ß'],
  es: ['á', 'é', 'í', 'ó', 'ú', 'ü', 'ñ', '¿'],
  tr: ['ç', 'ğ', 'ı', 'ö', 'ş', 'ü'],
} as const satisfies Record<Lang, readonly string[]>;
