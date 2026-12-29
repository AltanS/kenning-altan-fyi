/** The four parts of Practice. Each has its own address, and old `?section=` links still land there. */
import type { TopicId } from '#app/lib/dictionary/contracts';
import { topicOf } from '../vocab/topics';
import { isWeek } from '../week/paths';

export type SectionId = 'today' | 'grammar' | 'vocabulary' | 'talk';

const SECTIONS: readonly SectionId[] = ['today', 'grammar', 'vocabulary', 'talk'];

const SECTION_PATHS = {
  today: '/practice',
  grammar: '/grammar',
  vocabulary: '/vocabulary',
  talk: '/talk',
} as const satisfies Record<SectionId, string>;

/** Today when the address names none, or one that we do not know. */
export function sectionOf(search: URLSearchParams): SectionId {
  const named = search.get('section');
  return SECTIONS.find((section) => section === named) ?? 'today';
}

export function sectionPath(section: SectionId): string {
  return SECTION_PATHS[section];
}

/** The words of one topic of the word list. */
export function topicPath(topic: TopicId): string {
  return `/vocabulary/${topic}`;
}

/** Where a legacy `/practice?section=...` link leads now, or null when it stays on `/practice`. */
export function legacySectionRedirect(search: URLSearchParams): string | null {
  if (isWeek(search)) return null;
  const section = sectionOf(search);
  if (section === 'today') return null;
  if (section === 'vocabulary') {
    const topic = topicOf(search);
    return topic === null ? sectionPath('vocabulary') : topicPath(topic);
  }
  return sectionPath(section);
}
