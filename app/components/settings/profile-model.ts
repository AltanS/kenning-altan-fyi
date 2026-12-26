/** The two kinds of profile rows, and what they are before the reader chose anything. */
import { LANGS, type ExplainLang, type Lang } from '#app/lib/lang';
import type { LanguageProfile, PersonProfile, ProfileRow } from '#app/lib/store/ports';

export function personProfile(rows: readonly ProfileRow[], uiLanguage: ExplainLang): PersonProfile {
  const found = rows.find((row) => row.kind === 'person');
  return found ?? { id: 'me', kind: 'person', activeLang: null, explainIn: uiLanguage, lookupsIn: true };
}

/** The app language, unless it is the language being learned. */
export function defaultGloss(lang: Lang, uiLanguage: ExplainLang): Lang {
  if (uiLanguage !== lang) return uiLanguage;
  return lang === 'en' ? 'de' : 'en';
}

export function languageProfile(rows: readonly ProfileRow[], lang: Lang, uiLanguage: ExplainLang): LanguageProfile {
  const found = rows.find((row): row is LanguageProfile & ProfileRow => row.kind === 'language' && row.id === lang);
  return found ?? { id: lang, kind: 'language', glossLang: defaultGloss(lang, uiLanguage), size: 'normal', source: 'own', startUnit: null };
}

export function glossChoices(lang: Lang): Lang[] {
  return LANGS.filter((other) => other !== lang);
}
