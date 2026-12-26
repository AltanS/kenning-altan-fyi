import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';

import type { Lang } from '#app/lib/lang';
import { usePageServices } from '#app/lib/page/services';
import { createTranslateRun, type RunState, type TranslateRun } from '#app/lib/page/translate-run';
import { useStore } from '#app/lib/store/use-live';

interface RunOnScreen {
  run: TranslateRun;
  state: RunState;
}

export function useTranslateRun(ui: Lang): RunOnScreen {
  const store = useStore();
  const { translator, lookUp, lexicon } = usePageServices();
  const run = useMemo(
    () =>
      createTranslateRun({
        store,
        translator,
        lookUp,
        lexicon,
        ui,
        now: Date.now,
        isOnline: () => navigator.onLine,
        wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
      }),
    [store, translator, lookUp, lexicon, ui],
  );
  return { run, state: useSyncExternalStore(run.subscribe, run.state, run.state) };
}

/** Under this an answer is simply there. A sign that something works would only flicker. */
const QUIET_MS = 150;

/** What to draw. A lookup that starts keeps the old answer in place for a moment, so a quick answer moves nothing twice. */
export function useCalmState(state: RunState): RunState {
  const [drawn, setDrawn] = useState(state);
  const isWorking = state.step === 'working';
  useEffect(() => {
    if (!isWorking) return;
    const timer = setTimeout(() => setDrawn(state), QUIET_MS);
    return () => clearTimeout(timer);
  }, [isWorking, state]);
  if (!isWorking && drawn !== state) setDrawn(state);
  return isWorking ? drawn : state;
}
