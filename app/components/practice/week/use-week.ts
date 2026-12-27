import { useEffect, useState } from 'react';

import { useTutorServices } from '#app/components/model/tutor-services';
import { reportError } from '#app/lib/report-error';
import { useStore } from '#app/lib/store/use-live';
import type { LanguageContent } from '../content/language-content';
import { readClock } from '../learner/clock';
import type { PlanPage } from '../plan/read-plan';
import { readWeekPage, type WeekPage } from './week-topics';

/**
 * undefined until it was read, null when this week has no lesson. It is read again with each new plan of the
 * day, and the old one stays until then.
 */
export function useWeek(content: LanguageContent, trigger: PlanPage | null): WeekPage | null | undefined {
  const store = useStore();
  const { tutor } = useTutorServices();
  const [week, setWeek] = useState<WeekPage | null | undefined>(undefined);

  useEffect(() => {
    let isCurrent = true;
    readWeekPage({ store, readWeek: tutor.week, content, now: readClock().now })
      .then((found) => isCurrent && setWeek(found))
      .catch((cause: Error) => {
        reportError(cause, { operation: 'read-week', lang: content.lang });
        // The plan of today works without it.
        if (isCurrent) setWeek(null);
      });
    return () => {
      isCurrent = false;
    };
  }, [store, tutor, content, trigger]);

  return week;
}
