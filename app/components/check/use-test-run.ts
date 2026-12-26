import { useCallback, useEffect, useRef, useState } from 'react';

import { reportError } from '#app/lib/report-error';
import { createTestTranslator } from './engines';
import type { Direction } from './pairs';
import { TEST_SENTENCES } from './sentences';
import { failureOf, runPairTest, type TestedSentence, type TestFailure } from './test-run';

export interface TestRun extends Direction {
  phase: 'preparing' | 'running' | 'done' | 'failed';
  progress: number;
  readyMs: number | null;
  sentences: TestedSentence[];
  failure: TestFailure | null;
  /** The browser's translator would not start, and Kenning's was tested instead. */
  browserRefused: boolean;
}

export interface StartTest extends Direction {
  /** True when nothing answers yet, or the reader asked for the better translator. */
  getReady: boolean;
}

/** `onSettled` runs after every run, a failed one too. */
export function useTestRun(onSettled: () => void) {
  const [run, setRun] = useState<TestRun | null>(null);
  const running = useRef<AbortController | null>(null);
  useEffect(() => () => running.current?.abort(), []);

  const start = useCallback(
    ({ from, to, getReady }: StartTest) => {
      running.current?.abort();
      const controller = new AbortController();
      running.current = controller;
      const { signal } = controller;
      const change = (patch: (shown: TestRun) => Partial<TestRun>): void => {
        if (signal.aborted) return;
        setRun((shown) => (shown === null ? shown : { ...shown, ...patch(shown) }));
      };
      setRun({ from, to, phase: 'preparing', progress: 0, readyMs: null, sentences: [], failure: null, browserRefused: false });

      // Started here, inside the tap, with no await before it.
      const work = runPairTest({
        createTranslator: createTestTranslator,
        onBrowserRefused: () => change(() => ({ phase: 'preparing', progress: 0, browserRefused: true })),
        from,
        to,
        sentences: TEST_SENTENCES[from],
        signal,
        getReady,
        now: () => performance.now(),
        onProgress: (progress) => change(() => ({ progress })),
        onFirstAnswer: (readyMs) => change(() => ({ phase: 'running', readyMs })),
        onSentence: (sentence) => change((shown) => ({ sentences: [...shown.sentences, sentence] })),
      });
      const settle = async (): Promise<void> => {
        try {
          await work;
          change(() => ({ phase: 'done' }));
        } catch (cause) {
          if (signal.aborted) return;
          const error = cause instanceof Error ? cause : new Error(String(cause));
          reportError(error, { operation: 'device-check-test' });
          change(() => ({ phase: 'failed', failure: failureOf(error) }));
        } finally {
          onSettled();
        }
      };
      void settle();
    },
    [onSettled],
  );

  return { run, start };
}
