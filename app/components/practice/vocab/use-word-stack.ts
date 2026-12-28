import { useCallback, useMemo } from 'react';

import type { Store } from '#app/lib/store/ports';
import { useLive, useStore } from '#app/lib/store/use-live';
import { learningDay } from '#app/lib/tutor/types';
import type { LanguageContent } from '../content/language-content';
import { readClock } from '../learner/clock';
import type { LearnerSetup } from '../learner/learner-setup';
import { useWake } from '../plan/use-wake';
import { wordStack, type WordStack } from './word-stack';

async function readWords({ rows, cards }: Store) {
  const [items, all] = await Promise.all([rows.items.list(), cards.upcoming(0, Number.MAX_SAFE_INTEGER)]);
  return { items, cards: all };
}

/** The words of the learner, counted again with every lookup and every answer. null until the store answers. */
export function useWordStack(content: LanguageContent, { glossLang }: Pick<LearnerSetup, 'glossLang'>): WordStack | null {
  const store = useStore();
  const wakes = useWake();
  const found = useLive<Awaited<ReturnType<typeof readWords>> | null>(
    useCallback(() => readWords(store), [store]),
    null,
  );
  // A phone keeps the page open over night, and what is due then is not what was due yesterday.
  const today = useMemo(() => ({ wakes, day: learningDay(readClock().now) }), [wakes]).day;
  return useMemo(
    () =>
      found === null ? null : wordStack({ rows: found.items, cards: found.cards, content, glossLang, today }),
    [found, content, glossLang, today],
  );
}
