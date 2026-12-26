import { useCallback, useEffect, useState } from 'react';

import { OWN_COURSE_KIND } from '#app/lib/own-course/format';
import { reportError } from '#app/lib/report-error';
import type { Store } from '#app/lib/store/ports';
import { useLive, useStore } from '#app/lib/store/use-live';
import { useContentSource } from '../content/content-context';
import type { LanguageContent } from '../content/language-content';
import { readClock } from '../learner/clock';
import type { LearnerSetup } from '../learner/learner-setup';
import { readPlan, type PlanPage } from './read-plan';
import { useWake } from './use-wake';

/** A new answer or mark is among the newest events. */
const NEWEST = 50;

/** A course can be large, and its version says that it changed. */
async function ownCourseVersions({ documents }: Store['rows']) {
  const courses = await documents.where('kind', OWN_COURSE_KIND);
  return courses.map(({ id, at, updatedAt }) => ({ id, at, updatedAt }));
}

/**
 * Everything a plan is made of, only to notice that it changed. The planner may ask the packs too, and a live
 * query that waits for anything but the store no longer sees what it reads after that. So the plan is made outside.
 */
async function planInputs({ rows, reviews, cards, kv }: Store) {
  return Promise.all([
    rows.profile.list(),
    rows.items.list(),
    rows.favorites.list(),
    reviews.recent(NEWEST),
    cards.upcoming(0, Number.MAX_SAFE_INTEGER),
    kv.get('lastFinishedDay'),
    kv.get('startedPlan'),
    ownCourseVersions(rows),
  ]);
}

/** The page for today, made again when a word, an answer or a setting changes. null until it is there. */
export function usePlanPage({
  content,
  profile,
  glossLang,
}: {
  content: LanguageContent;
} & Pick<LearnerSetup, 'profile' | 'glossLang'>): PlanPage | null {
  const store = useStore();
  const { planner } = useContentSource();
  const wakes = useWake();
  const inputs = useLive<Awaited<ReturnType<typeof planInputs>> | null>(
    useCallback(() => planInputs(store), [store]),
    null,
  );
  const [page, setPage] = useState<PlanPage | null>(null);

  useEffect(() => {
    if (inputs === null) return;
    let isCurrent = true;
    const plan = async (): Promise<void> => {
      const next = await readPlan(store, { planner, content, profile, glossLang, now: readClock().now });
      if (isCurrent) setPage(next);
    };
    plan().catch((error: Error) => reportError(error, { operation: 'plan-today' }));
    return () => {
      isCurrent = false;
    };
  }, [inputs, wakes, store, planner, content, profile, glossLang]);

  return page;
}
