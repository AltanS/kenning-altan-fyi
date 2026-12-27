import { useCallback, useEffect, useRef } from 'react';

/** A signal for the next piece of work. It ends the one before, and leaving the screen ends the last one. */
export function useAbortable(): () => AbortSignal {
  const current = useRef<AbortController | null>(null);
  useEffect(() => () => current.current?.abort(), []);
  return useCallback(() => {
    current.current?.abort();
    current.current = new AbortController();
    return current.current.signal;
  }, []);
}
