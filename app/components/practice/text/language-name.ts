/** A language named inside a sentence of the interface: "Translate into Turkish". */
import type { Lang } from '#app/lib/lang';

export function languageName(lang: Lang, uiLanguage: string): string {
  return new Intl.DisplayNames([uiLanguage], { type: 'language', fallback: 'code' }).of(lang) ?? lang;
}
