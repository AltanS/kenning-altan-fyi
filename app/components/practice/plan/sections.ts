/** The four parts of Practice. The address names the open one, so a reload and a kept link lead back to it. */
import type { TopicId } from '#app/lib/dictionary/contracts';

export type SectionId = 'today' | 'grammar' | 'vocabulary' | 'talk';

const SECTIONS: readonly SectionId[] = ['today', 'grammar', 'vocabulary', 'talk'];

/** Today when the address names none, or one that we do not know. */
export function sectionOf(search: URLSearchParams): SectionId {
  const named = search.get('section');
  return SECTIONS.find((section) => section === named) ?? 'today';
}

export function sectionPath(section: SectionId): string {
  return section === 'today' ? '/practice' : `/practice?section=${section}`;
}

/** The words of one topic of the word list. */
export function topicPath(topic: TopicId): string {
  return `${sectionPath('vocabulary')}&topic=${topic}`;
}
