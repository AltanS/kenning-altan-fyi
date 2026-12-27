/** The models that this device writes courses with, as they are now. null until everything has answered once. */
import { useCallback, useEffect, useState } from 'react';

import { readCourseModels, type CourseModels, type KeptValues } from '#app/lib/own-course/course-models';
import { DEFAULT_LIMIT_USD } from '#app/lib/own-course/model-choice';
import { pageModels } from '#app/lib/own-course/page-models';
import { reportError } from '#app/lib/report-error';
import { useLive, useStore } from '#app/lib/store/use-live';

export function useCourseModels(): CourseModels | null {
  const { kv } = useStore();
  const kept = useLive(
    useCallback(async (): Promise<KeptValues | null> => {
      const [limitUsd, probes, classes] = await Promise.all([kv.get('aiCourseLimitUsd'), kv.get('aiProbes'), kv.get('aiClass')]);
      return { limitUsd: limitUsd ?? DEFAULT_LIMIT_USD, probes: probes ?? {}, classes: classes ?? {} };
    }, [kv]),
    null,
  );
  const [models, setModels] = useState<CourseModels | null>(null);

  useEffect(() => {
    if (kept === null) return;
    /** Only the newest question may answer: an older one can come back later. */
    let newest = 0;
    async function read(values: KeptValues): Promise<void> {
      newest += 1;
      const mine = newest;
      try {
        const next = await readCourseModels(pageModels.read(), values);
        if (mine === newest) setModels(next);
      } catch (cause) {
        reportError(cause, { operation: 'read-course-models' });
      }
    }
    void read(kept);
    const stop = pageModels.subscribe(() => void read(kept));
    return () => {
      newest += 1;
      stop();
    };
  }, [kept]);

  return models;
}
