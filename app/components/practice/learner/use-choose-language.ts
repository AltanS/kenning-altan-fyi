import { useCallback } from 'react';

import type { ExplainLang, Lang } from '#app/lib/lang';
import { reportError } from '#app/lib/report-error';
import { useStore } from '#app/lib/store/use-live';
import { chooseLanguage } from './profile-writes';

/** Keeps the language that is learned from now on. */
export function useChooseLanguage(explainIn: ExplainLang): (lang: Lang) => void {
  const store = useStore();
  return useCallback(
    (lang) => {
      chooseLanguage(store, { lang, explainIn }).catch((error: Error) =>
        reportError(error, { operation: 'choose-language' }),
      );
    },
    [store, explainIn],
  );
}
