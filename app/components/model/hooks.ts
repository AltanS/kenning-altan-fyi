import { useCallback, useEffect, useRef, useState } from 'react';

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

/** true once `isOn` has lasted `ms`, so a fast answer shows no waiting line. */
export function useAfter(isOn: boolean, ms: number): boolean {
  const [isDue, setDue] = useState(false);
  useEffect(() => {
    if (!isOn) return;
    const timer = setTimeout(() => setDue(true), ms);
    return () => {
      clearTimeout(timer);
      setDue(false);
    };
  }, [isOn, ms]);
  return isOn && isDue;
}
