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
