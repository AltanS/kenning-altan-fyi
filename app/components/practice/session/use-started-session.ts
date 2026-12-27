import { useEffect, useState } from 'react';

import { useTutorServices } from '#app/components/model/tutor-services';
import { reportError } from '#app/lib/report-error';
import { useStore } from '#app/lib/store/use-live';
import { useContentSource } from '../content/content-context';
import type { LanguageContent } from '../content/language-content';
import { readClock } from '../learner/clock';
import type { LearnerSetup } from '../learner/learner-setup';
import { startSession, type SessionRequest, type StartedSession } from './start-session';

export type StartState = { state: 'loading' } | { state: 'failed' } | { state: 'ready'; started: StartedSession };

export interface StartProps {
  content: LanguageContent;
  setup: LearnerSetup;
  request: SessionRequest;
}

/**
 * Plans once. The inputs of the first render stay, because the plan of a running session must not
 * change under the learner when a row changes in another tab.
 */
export function useStartedSession(props: StartProps): StartState {
  const store = useStore();
  const { planner } = useContentSource();
  const { tutor } = useTutorServices();
  const [input] = useState(props);
  const [state, setState] = useState<StartState>({ state: 'loading' });

  useEffect(() => {
    let isCurrent = true;
    const open = async (): Promise<StartState> => {
      try {
        const deps = { store, planner, readWeek: tutor.week, clock: readClock() };
        return { state: 'ready', started: await startSession({ ...deps, ...input }) };
      } catch (error) {
        reportError(error, { operation: 'start-session' });
        return { state: 'failed' };
      }
    };
    const start = async (): Promise<void> => {
      const next = await open();
      if (isCurrent) setState(next);
    };
    void start();
    return () => {
      isCurrent = false;
    };
  }, [store, planner, tutor, input]);

  return state;
}
