import { useCallback, useEffect, useState } from 'react';

import type { Lang } from '#app/lib/lang';
import { reportError } from '#app/lib/report-error';
import { useContentSource } from './content-context';
import { buildLanguageContent, type LanguageContent } from './language-content';

export interface LoadedContent {
  /** null while it loads. The old language never shows under the new name. */
  content: LanguageContent | null;
  reload: () => void;
}

/** The content of the learned language. Unreadable packs count as absent ones, so own words always work. */
export function useLanguageContent(lang: Lang | null): LoadedContent {
  const source = useContentSource();
  const [content, setContent] = useState<LanguageContent | null>(null);
  const [round, setRound] = useState(0);

  useEffect(() => {
    if (lang === null) return;
    let isCurrent = true;
    const show = (next: LanguageContent): void => {
      if (isCurrent) setContent(next);
    };
    source.load(lang).then(show, (cause) => {
      reportError(cause, { operation: 'load-practice-content', lang });
      show(buildLanguageContent({ lang, course: { state: 'unknown' }, concepts: [] }));
    });
    return () => {
      isCurrent = false;
    };
  }, [source, lang, round]);

  const reload = useCallback(() => setRound((count) => count + 1), []);
  return { content: content?.lang === lang ? content : null, reload };
}

/**
 * Loads the content again when the course has come, or when a network is back that it waited for. Not for a
 * session: the exercises there must not change under the hands of the learner.
 */
export function useCourseArrival({ content, reload }: LoadedContent): void {
  const course = content?.course ?? null;
  useEffect(() => {
    if (course === null) return;
    if (course.state === 'arriving') {
      let isCurrent = true;
      void course.settled.then(() => isCurrent && reload());
      return () => {
        isCurrent = false;
      };
    }
    if (course.state !== 'absent' && course.state !== 'unknown') return;
    globalThis.addEventListener('online', reload);
    return () => globalThis.removeEventListener('online', reload);
  }, [course, reload]);
}
