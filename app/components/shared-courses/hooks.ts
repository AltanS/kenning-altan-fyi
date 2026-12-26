import { useCallback, useEffect, useMemo, useState } from 'react';

import { useIsOffline } from '#app/hooks/use-is-offline';
import { createShelf, type Shelf } from '#app/lib/own-course/shelf';
import { useStore } from '#app/lib/store/use-live';

export function useShelf(): Shelf {
  const store = useStore();
  return useMemo(() => createShelf({ store }), [store]);
}

export interface Request<Value> {
  /** null while the first answer for this question is on its way. */
  value: Value | null;
  reload: () => void;
}

/**
 * Asks once per question (`load` must be stable, null asks nothing), again after `reload` and when the
 * connection comes back or goes. An answer to an older question is dropped.
 */
export function useRequest<Value>(load: (() => Promise<Value>) | null): Request<Value> {
  const isOffline = useIsOffline();
  const [round, setRound] = useState(0);
  const [answer, setAnswer] = useState<{ load: () => Promise<Value>; value: Value } | null>(null);
  useEffect(() => {
    if (load === null) return undefined;
    let isLatest = true;
    async function ask(question: () => Promise<Value>): Promise<void> {
      const value = await question();
      if (isLatest) setAnswer({ load: question, value });
    }
    void ask(load);
    return () => {
      isLatest = false;
    };
  }, [load, round, isOffline]);
  const reload = useCallback(() => {
    setAnswer(null);
    setRound((last) => last + 1);
  }, []);
  return { value: answer !== null && answer.load === load ? answer.value : null, reload };
}
