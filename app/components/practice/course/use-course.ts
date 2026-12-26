import { useCallback } from 'react';

import { useLive, useStore } from '#app/lib/store/use-live';
import type { LanguageContent } from '../content/language-content';
import type { LearnerSetup } from '../learner/learner-setup';
import { readUnits } from '../plan/read-plan';
import type { UnitRow } from './unit-states';

/** The units with the learner's place in them. null until the store answers. */
export function useUnits(content: LanguageContent, { profile }: Pick<LearnerSetup, 'profile'>): UnitRow[] | null {
  const store = useStore();
  const query = useCallback(
    async (): Promise<UnitRow[] | null> => readUnits(store, { content, profile }),
    [store, content, profile],
  );
  return useLive(query, null);
}
