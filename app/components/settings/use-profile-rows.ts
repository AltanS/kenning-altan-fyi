import { useCallback } from 'react';

import type { LearnerItem, ProfileRow } from '#app/lib/store/ports';
import { useLive, useStore } from '#app/lib/store/use-live';

export interface ProfileRows {
  profiles: readonly ProfileRow[];
  /** The words of the reader: before a setting, they say which language the meanings are read in. */
  items: readonly LearnerItem[];
}

/** null until the first read. */
export function useProfileRows(): ProfileRows | null {
  const store = useStore();
  return useLive(
    useCallback(async () => {
      const [profiles, items] = await Promise.all([store.rows.profile.list(), store.rows.items.list()]);
      return { profiles, items };
    }, [store]),
    null,
  );
}
