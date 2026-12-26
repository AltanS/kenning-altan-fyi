/** Which pair is the reader's, and in which order the page lists all of them. */
import { personProfile, languageProfile } from '#app/components/settings/profile-model';
import { partnerLanguage, resolveLanguagePair } from '#app/lib/dictionary/language-pair';
import { LANGS, type ExplainLang, type Lang } from '#app/lib/lang';
import type { SetupInput } from '#app/components/practice/learner/learner-setup';

export interface Direction {
  from: Lang;
  to: Lang;
}

export interface ReaderChoices {
  /** The profile rows and the words of the reader. */
  rows: Pick<SetupInput, 'profiles' | 'items'>;
  uiLanguage: ExplainLang;
  /** `document.cookie`: it holds the pair the translator was last set to. */
  cookie: string;
}

/** The learned language into the meaning language. Without one, the pair of the translator. */
export function readerPair({ rows, uiLanguage, cookie }: ReaderChoices): Direction {
  const { activeLang } = personProfile(rows.profiles, uiLanguage);
  if (activeLang !== null)
    return { from: activeLang, to: languageProfile({ ...rows, lang: activeLang, uiLanguage }).glossLang };
  const { source, target } = resolveLanguagePair({ from: null, to: null, cookieHeader: cookie });
  return { from: source === 'detect' ? partnerLanguage(target) : source, to: target };
}

export function allDirections(): Direction[] {
  return LANGS.flatMap((from) => LANGS.filter((to) => to !== from).map((to) => ({ from, to })));
}

export function isSameDirection(one: Direction, other: Direction): boolean {
  return one.from === other.from && one.to === other.to;
}
