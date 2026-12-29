import { useEffect, useState } from 'react';

import type { TutorModel } from '#app/lib/ai/tutor/contracts';
import { reportError } from '#app/lib/report-error';
import { useStore } from '#app/lib/store/use-live';
import { useTutorServices } from './tutor-services';

/**
 * The capable model for Translate desk checks and exploration, as long as the screen is open:
 * it follows a change in Settings, also from another tab. undefined while it is read, null without a model.
 */
export function useCapableModel(): TutorModel | null | undefined {
  const { kv, live } = useStore();
  const { tutor } = useTutorServices();
  const [model, setModel] = useState<TutorModel | null>();
  useEffect(() => {
    let isCurrent = true;
    /** Two changes in a row can be answered in the wrong order. */
    let latest = 0;
    const report = (cause: unknown): void => reportError(cause, { operation: 'tutor-capable-model' });
    const stop = live.watch(
      () => Promise.all([kv.get('aiRoles'), kv.get('aiConnections')]),
      () => {
        latest += 1;
        const turn = latest;
        tutor
          .capableModel()
          .then((found) => isCurrent && turn === latest && setModel(found))
          .catch(report);
      },
      report,
    );
    return () => {
      isCurrent = false;
      stop();
    };
  }, [kv, live, tutor]);
  return model;
}
