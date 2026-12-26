/**
 * The names of the served languages, for a screen in the browser.
 *
 * `detect-language.ts` and its neighbours pull in the database schema. Nothing here does.
 */
import { LANGUAGE_NAMES } from '#app/lib/dictionary/language-pair';
import { LANGS, type Lang } from '#app/lib/lang';

/** Each language in its own name, for the language bar. */
export const LANGUAGE_CHOICES = LANGS.map((lang) => ({ lang, name: LANGUAGE_NAMES[lang] }));

export function nativeName(lang: Lang): string {
  return LANGUAGE_NAMES[lang];
}

/** "Turkish" or "Türkisch": a language as the reader calls it. */
export function languageName(lang: Lang, uiLanguage: string): string {
  return new Intl.DisplayNames([uiLanguage], { type: 'language' }).of(lang) ?? LANGUAGE_NAMES[lang];
}
