import { useEffect, useState } from 'react';

/** Counts how often the page came back into view. A phone keeps it open over night, and yesterday's plan is not today's. */
export function useWake(): number {
  const [count, setCount] = useState(0);
  useEffect(() => {
    const onVisible = (): void => {
      if (document.visibilityState === 'visible') setCount((before) => before + 1);
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, []);
  return count;
}
