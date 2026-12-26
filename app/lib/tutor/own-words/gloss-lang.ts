/**
 * The one language a learner reads meanings in. The pages and the planner both ask here: a word without a meaning in
 * this language is not asked, so two answers to the question would count different steps.
 */
import type { Lang } from '#app/lib/lang';
import type { LanguageProfile, LearnerItem } from '#app/lib/store/ports';
import { candidateKeys } from '#app/lib/tutor/own-words/recall-items';

export interface GlossLangInput {
  lang: Lang | null;
  /** The profile of `lang`, null until the learner set something about it. */
  profile: Pick<LanguageProfile, 'glossLang'> | null;
  rows: readonly Pick<LearnerItem, 'lang' | 'glossLang' | 'addedAt'>[];
}

/**
 * What the learner set. Before that, the language most of their words were looked up in, and the earlier one of two
 * that are even, so that one more word does not turn every meaning around. null before the first word.
 */
export function glossLangOf({ lang, profile, rows }: GlossLangInput): Lang | null {
  if (profile !== null) return profile.glossLang;
  const counts = new Map<Lang, number>();
  for (const row of rows.filter((candidate) => candidate.lang === lang).toSorted((a, b) => a.addedAt - b.addedAt))
    counts.set(row.glossLang, (counts.get(row.glossLang) ?? 0) + 1);
  const most = Math.max(...counts.values());
  return [...counts].find(([, count]) => count === most)?.[0] ?? null;
}

/**
 * The cards of words that have no meaning in the learner's language. They stay as they are and wait, because the
 * learner can set another language again.
 */
export function unreadableKeys(rows: readonly LearnerItem[], isReadable: (row: LearnerItem) => boolean): Set<string> {
  const readable = new Set(rows.filter(isReadable).flatMap(candidateKeys));
  return new Set(rows.flatMap(candidateKeys).filter((key) => !readable.has(key)));
}
