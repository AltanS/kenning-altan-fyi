/** The one language a learner practises now. The planner, the pages of Practice and Settings all ask here. */
import type { Lang } from '#app/lib/lang';
import type { LearnerItem, ProfileRow } from '#app/lib/store/ports';

export interface ActiveLangInput {
  profiles: readonly ProfileRow[];
  items: readonly Pick<LearnerItem, 'lang' | 'lastLookupAt'>[];
}

/** What the learner chose. Before that, the language of the newest word that was looked up. null before the first word. */
export function activeLangOf({ profiles, items }: ActiveLangInput): Lang | null {
  const person = profiles.find((row) => row.kind === 'person');
  const [newest] = items.toSorted((a, b) => b.lastLookupAt - a.lastLookupAt);
  return person?.activeLang ?? newest?.lang ?? null;
}
