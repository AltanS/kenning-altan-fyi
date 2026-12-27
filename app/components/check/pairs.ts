/** Which pair is the reader's, and in which order the page lists all of them. */
import { readerProfile } from '#app/components/settings/profile-model';
import { LANGS, type ExplainLang, type Lang } from '#app/lib/lang';
import { firstPair, partnerLanguage, type Pair } from '#app/lib/page/pair';
import type { SetupInput } from '#app/components/practice/learner/learner-setup';

export interface Direction {
  from: Lang;
  to: Lang;
}

export interface ReaderChoices {
  /** The profile rows and the words of the reader. */
  rows: Pick<SetupInput, 'profiles' | 'items'>;
  uiLanguage: ExplainLang;
  /** What the translator was last set to, null when nobody has set it. */
  translator: Pair | null;
}

/** The learned language into the meaning language. Without one, the pair of the translator. */
export function readerPair({ rows, uiLanguage, translator }: ReaderChoices): Direction {
  const { lang, profile } = readerProfile({ ...rows, uiLanguage });
  if (lang !== null && profile !== null) return { from: lang, to: profile.glossLang };
  const pair = translator ?? firstPair(uiLanguage);
  return { from: pair.from === 'detect' ? partnerLanguage(pair.to) : pair.from, to: pair.to };
}

export function allDirections(): Direction[] {
  return LANGS.flatMap((from) => LANGS.filter((to) => to !== from).map((to) => ({ from, to })));
}

export function isSameDirection(one: Direction, other: Direction): boolean {
  return one.from === other.from && one.to === other.to;
}
