import { useCallback, useEffect, useState } from 'react';

import { useTutorServices } from '#app/components/model/tutor-services';
import type { TutorModel } from '#app/lib/ai/tutor/contracts';
import { reportError } from '#app/lib/report-error';

export interface ModelOfTutor {
  /** undefined while it is read, null when no model is set. */
  model: TutorModel | null | undefined;
  /** Reads it once more, after the learner may have chosen one. */
  readAgain: () => Promise<TutorModel | null>;
}

export function useTutorModel(): ModelOfTutor {
  const { tutor } = useTutorServices();
  const [model, setModel] = useState<TutorModel | null | undefined>(undefined);

  const readAgain = useCallback(async () => {
    const next = await tutor.model();
    setModel(next);
    return next;
  }, [tutor]);

  useEffect(() => {
    let isCurrent = true;
    tutor
      .model()
      .then((found) => isCurrent && setModel(found))
      .catch((cause: Error) => {
        reportError(cause, { operation: 'tutor-model' });
        // The page works without a model, so it goes on as if there were none.
        if (isCurrent) setModel(null);
      });
    return () => {
      isCurrent = false;
    };
  }, [tutor]);

  return { model, readAgain };
}
