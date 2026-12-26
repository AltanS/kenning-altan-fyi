/** Which language is learned, and in which languages its meanings and its rules are read. */
import { EXPLAIN_LANGS, LANGS, type ExplainLang, type Gloss, type Lang } from '#app/lib/lang';
import type { LanguageProfile, LearnerItem, PersonProfile, ProfileRow } from '#app/lib/store/ports';
import { glossLangOf } from '#app/lib/tutor/own-words/gloss-lang';

export interface LearnerSetup {
  /** null before a language was picked and before a word was looked up. */
  lang: Lang | null;
  /** The profile of `lang`, null until the learner changes something about it. */
  profile: LanguageProfile | null;
  person: PersonProfile | null;
  explainIn: ExplainLang;
  /** The one language of every meaning. */
  glossLang: Lang;
  /** The same for each language, because a rule or a talk of another one can be opened too. */
  glossLangs: Readonly<Record<Lang, Lang>>;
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
  items: readonly Pick<LearnerItem, 'lang' | 'glossLang' | 'addedAt' | 'lastLookupAt'>[];
  uiLanguage: string;
}

/** The rules for both languages are those of the planner (read-learner.ts), so the page and the plan never disagree. */
export function learnerSetup({ profiles, items, uiLanguage }: SetupInput): LearnerSetup {
  const person = profiles.find((row): row is PersonProfile => row.kind === 'person') ?? null;
  const [newest] = items.toSorted((a, b) => b.lastLookupAt - a.lastLookupAt);
  const lang = person?.activeLang ?? newest?.lang ?? null;
  const profileOf = (of: Lang | null): LanguageProfile | null =>
    profiles.find((row): row is LanguageProfile => row.kind === 'language' && row.id === of) ?? null;
  const explainIn = person?.explainIn ?? toExplainLang(uiLanguage);
  const glossOf = (of: Lang): Lang =>
    glossLangOf({ lang: of, profile: profileOf(of), rows: items }) ?? defaultGlossLang({ lang: of, explainIn });
  const glossLangs = { de: glossOf('de'), en: glossOf('en'), es: glossOf('es'), tr: glossOf('tr') };
  const glossLang = lang === null ? explainIn : glossLangs[lang];
  return { lang, profile: profileOf(lang), person, explainIn, glossLang, glossLangs };
}

/** The same learner, reading something in another language: a rule card or a talk opened from elsewhere in the app. */
export function setupFor(setup: LearnerSetup, lang: Lang): LearnerSetup {
  if (lang === setup.lang) return setup;
  return { ...setup, lang, profile: null, glossLang: setup.glossLangs[lang] };
}

export interface ShownGloss {
  text: string;
  lang: Lang;
}

/** The meaning in the learner's language, or none. A meaning in another language is never put in its place. */
export function pickGloss(gloss: Gloss, { glossLang }: Pick<LearnerSetup, 'glossLang'>): ShownGloss | null {
  const text = gloss[glossLang] ?? '';
  return text === '' ? null : { text, lang: glossLang };
}

/** The entries that have a meaning in the learner's language, each with it. The others are left out. */
export function withMeaning<T extends { gloss: Gloss }>(
  entries: readonly T[],
  setup: Pick<LearnerSetup, 'glossLang'>,
): { entry: T; meaning: ShownGloss }[] {
  return entries.flatMap((entry) => {
    const meaning = pickGloss(entry.gloss, setup);
    return meaning === null ? [] : [{ entry, meaning }];
  });
}
