/** One try of a sheet to connect: it runs, then it goes on or says why not. */
import { useState } from 'react';

import type { AiProblem, Connection } from '#app/lib/ai/model/port';
import { reportError } from '#app/lib/report-error';
import type { Connected } from './ai-connect';

export type Attempt =
  | { at: 'idle' }
  | { at: 'busy' }
  /** `connection` is null when it could not even be made. */
  | { at: 'failed'; connection: Connection | null; problem: AiProblem }
  /** It answers, and it has no model to choose. */
  | { at: 'empty'; connection: Connection };

export interface Attempts {
  attempt: Attempt;
  run: (work: () => Promise<Connected>) => Promise<void>;
  /** The learner types: the old answer is no answer to the new text. */
  reset: () => void;
}

const IDLE: Attempt = { at: 'idle' };

export function useAttempt(onConnected: (connected: Connected) => void): Attempts {
  const [attempt, setAttempt] = useState<Attempt>(IDLE);
  return {
    attempt,
    reset: () => setAttempt(IDLE),
    async run(work) {
      setAttempt({ at: 'busy' });
      try {
        const connected = await work();
        const { connection, check } = connected;
        if (!check.ok) return setAttempt({ at: 'failed', connection, problem: check.problem });
        if (check.models.length === 0) return setAttempt({ at: 'empty', connection });
        setAttempt(IDLE);
        onConnected(connected);
      } catch (cause) {
        reportError(cause, { operation: 'connect-model' });
        setAttempt({ at: 'failed', connection: null, problem: 'failed' });
      }
    },
  };
}
