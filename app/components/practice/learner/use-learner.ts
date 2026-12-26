import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';

import { useLive, useStore } from '#app/lib/store/use-live';
import { learnerSetup, type LearnerSetup } from './learner-setup';

/** null while the store answers for the first time. */
export function useLearner(): LearnerSetup | null {
  const store = useStore();
  const { i18n } = useTranslation();
  const uiLanguage = i18n.language;
  const query = useCallback(async (): Promise<LearnerSetup | null> => {
    const [profiles, items] = await Promise.all([store.rows.profile.list(), store.rows.items.list()]);
    return learnerSetup({ profiles, items, uiLanguage });
  }, [store, uiLanguage]);
  return useLive(query, null);
}
