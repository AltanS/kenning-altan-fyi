import i18n from '#app/i18n/i18n';
import type { ExplainLang } from '#app/lib/lang';

/** The app speaks two of the four languages. Everything that explains something is written in both. */
export function explainLangOf(language: string): ExplainLang {
  return language === 'de' ? 'de' : 'en';
}

/** The language of the page that is open. For code outside of React, a component uses `useExplainLang`. */
export function appLang(): ExplainLang {
  return explainLangOf(i18n.language);
}
