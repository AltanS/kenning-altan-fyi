import { useEffect, useState } from 'react';

import type { Lang } from '#app/lib/lang';
import { createShelf } from '#app/lib/own-course/shelf';
import { reportError } from '#app/lib/report-error';
import { useStore } from '#app/lib/store/use-live';
import { ownPartOf } from '#app/lib/tutor/plan/item-key';
import { langOfUnit } from '../course/unit-lang';

/**
 * The language of a unit. The id of an own part does not name it, so the shelf is asked. null while it answers, and
 * `lang: null` for a unit that is nowhere. It is read once: a session goes on when its course is deleted meanwhile.
 */
export function useUnitLang(unitId: string): { lang: Lang | null } | null {
  const store = useStore();
  const courseId = ownPartOf(unitId)?.courseId ?? null;
  const [found, setFound] = useState<{ courseId: string; lang: Lang | null } | null>(null);

  useEffect(() => {
    if (courseId === null) return;
    let isCurrent = true;
    const read = async (): Promise<void> => {
      const own = await createShelf({ store }).get(courseId);
      if (isCurrent) setFound({ courseId, lang: own?.course.lang ?? null });
    };
    read().catch((cause) => {
      reportError(cause, { operation: 'read-own-course' });
      if (isCurrent) setFound({ courseId, lang: null });
    });
    return () => {
      isCurrent = false;
    };
  }, [store, courseId]);

  if (courseId === null) return { lang: langOfUnit(unitId) };
  return found?.courseId === courseId ? found : null;
}
