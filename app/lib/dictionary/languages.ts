/** The names of the served languages, for a screen. */
import { LANGS, type Lang } from '#app/lib/lang';

/** Each language in its own name and never translated, so a reader finds theirs in a list they cannot read. */
const LANGUAGE_NAMES = {
  en: 'English',
  de: 'Deutsch',
  tr: 'Türkçe',
  es: 'Español',
} satisfies Record<Lang, string>;

/** Each language in its own name, for the language bar. */
export const LANGUAGE_CHOICES = LANGS.map((lang) => ({ lang, name: LANGUAGE_NAMES[lang] }));

export function nativeName(lang: Lang): string {
  return LANGUAGE_NAMES[lang];
}

/** "Turkish" or "Türkisch": a language as the reader calls it. */
export function languageName(lang: Lang, uiLanguage: string): string {
  return new Intl.DisplayNames([uiLanguage], { type: 'language' }).of(lang) ?? LANGUAGE_NAMES[lang];
}
