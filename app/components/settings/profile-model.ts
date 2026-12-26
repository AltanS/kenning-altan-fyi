/** The two kinds of profile rows, and what they are before the reader chose anything. */
import { learnerSetup, type SetupInput } from '#app/components/practice/learner/learner-setup';
import { LANGS, type ExplainLang, type Lang } from '#app/lib/lang';
import type { LanguageProfile, PersonProfile, ProfileRow } from '#app/lib/store/ports';

export function personProfile(rows: readonly ProfileRow[], uiLanguage: ExplainLang): PersonProfile {
  const found = rows.find((row) => row.kind === 'person');
  return found ?? { id: 'me', kind: 'person', activeLang: null, explainIn: uiLanguage, lookupsIn: true };
}

/** What the reader set for this language. Before that, the meaning language is the one Practice reads the meanings in. */
export function languageProfile({ lang, ...rows }: SetupInput & { lang: Lang }): LanguageProfile {
  const found = rows.profiles.find((row): row is LanguageProfile & ProfileRow => row.kind === 'language' && row.id === lang);
  return found ?? { id: lang, kind: 'language', glossLang: learnerSetup(rows).glossLangs[lang], size: 'normal', source: 'own', startUnit: null };
}

export function glossChoices(lang: Lang): Lang[] {
  return LANGS.filter((other) => other !== lang);
}
