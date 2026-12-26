import { useCallback, useEffect, useState } from 'react';

import { practiceStates, readPractice, type PracticeState } from '#app/lib/page/practice-mark';
import { usePageServices } from '#app/lib/page/services';
import { reportError } from '#app/lib/report-error';
import type { LearnerItem } from '#app/lib/store/ports';
import { useLive, useStore } from '#app/lib/store/use-live';

export interface PracticeRow {
  row: LearnerItem;
  /** null until the plan is made. The place for the words is kept free until then. */
  now: PracticeState | null;
}

/** The words of the reader with these ids, by id, and when each comes back. null until the first read. */
export function usePracticeStates(ids: readonly string[]): ReadonlyMap<string, PracticeRow> | null {
  const store = useStore();
  const { planToday } = usePageServices();
  const [states, setStates] = useState<ReadonlyMap<string, PracticeState>>(new Map());
  const wanted = ids.join('\n');
  const known = useLive(
    useCallback(async () => {
      // All words and stars are read: another word that enters can take the place of this one.
      const [items, favorites] = await Promise.all([store.rows.items.list(), store.rows.favorites.list()]);
      const asked = new Set(wanted.split('\n'));
      const rows = items.filter((row) => asked.has(row.id));
      return { rows, cards: await readPractice(store, rows), items, favorites };
    }, [store, wanted]),
    null,
  );

  useEffect(() => {
    if (known === null || known.rows.length === 0) return;
    let isCurrent = true;
    const read = async (): Promise<void> => {
      const next = await practiceStates({ rows: known.rows, cards: known.cards, planToday, now: Date.now() });
      if (isCurrent) setStates(next);
    };
    read().catch((cause: Error) => reportError(cause, { operation: 'practice-states' }));
    return () => {
      isCurrent = false;
    };
  }, [known, planToday]);

  return known === null ? null : new Map(known.rows.map((row) => [row.id, { row, now: states.get(row.id) ?? null }]));
}
