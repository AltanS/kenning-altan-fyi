/** Which language is learned, and in which languages its meanings and its rules are read. */
import { EXPLAIN_LANGS, LANGS, type ExplainLang, type Gloss, type Lang } from '#app/lib/lang';
import type { LanguageProfile, LearnerItem, PersonProfile, ProfileRow } from '#app/lib/store/ports';

export interface LearnerSetup {
  /** null before a language was picked and before a word was looked up. */
  lang: Lang | null;
  /** The profile of `lang`, null until the learner changes something about it. */
  profile: LanguageProfile | null;
  person: PersonProfile | null;
  explainIn: ExplainLang;
  glossLang: Lang;
}

export function toExplainLang(uiLanguage: string): ExplainLang {
  return EXPLAIN_LANGS.find((lang) => uiLanguage.startsWith(lang)) ?? 'en';
}

/** The language of the interface, unless that is the language to be learned. */
export function defaultGlossLang({ lang, explainIn }: { lang: Lang | null; explainIn: ExplainLang }): Lang {
  if (lang !== explainIn) return explainIn;
  return LANGS.find((other) => other !== lang) ?? explainIn;
}

export interface SetupInput {
  profiles: readonly ProfileRow[];
  items: readonly Pick<LearnerItem, 'lang' | 'lastLookupAt'>[];
  uiLanguage: string;
}

/** The language rule is the one of the planner (read-learner.ts), so the page and the plan never disagree. */
export function learnerSetup({ profiles, items, uiLanguage }: SetupInput): LearnerSetup {
  const person = profiles.find((row): row is PersonProfile => row.kind === 'person') ?? null;
  const [newest] = items.toSorted((a, b) => b.lastLookupAt - a.lastLookupAt);
  const lang = person?.activeLang ?? newest?.lang ?? null;
  const profile = profiles.find((row): row is LanguageProfile => row.kind === 'language' && row.id === lang) ?? null;
  const explainIn = person?.explainIn ?? toExplainLang(uiLanguage);
  return { lang, profile, person, explainIn, glossLang: profile?.glossLang ?? defaultGlossLang({ lang, explainIn }) };
}

/** The same learner, reading something in another language: a rule card or a talk opened from elsewhere in the app. */
export function setupFor(setup: LearnerSetup, lang: Lang): LearnerSetup {
  if (lang === setup.lang) return setup;
  return { ...setup, lang, profile: null, glossLang: defaultGlossLang({ lang, explainIn: setup.explainIn }) };
}

export interface ShownGloss {
  text: string;
  lang: Lang;
}

/** The meaning in the learner's language, else in the explanation language, else in any language there is. */
export function pickGloss(
  gloss: Gloss,
  { glossLang, explainIn }: Pick<LearnerSetup, 'glossLang' | 'explainIn'>,
): ShownGloss | null {
  for (const lang of [glossLang, explainIn, ...LANGS]) {
    const text = gloss[lang];
    if (text !== undefined && text !== '') return { text, lang };
  }
  return null;
}
