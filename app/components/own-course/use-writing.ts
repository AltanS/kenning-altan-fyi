/** What goes on around the writing page: the seconds, the screen that stays awake, the way back after no network. */
import { useEffect, useState } from 'react';

/** When this tab first saw the run writing, and when it stopped. After a reload nobody knows how long it took. */
const times = new Map<string, { since: number; until: number | null }>();

/** Whole seconds of writing, or null when this tab has not seen it write. */
export function useElapsed(courseId: string, isWriting: boolean): number | null {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const seen = times.get(courseId);
    if (!isWriting) {
      if (seen !== undefined && seen.until === null) seen.until = Date.now();
      return;
    }
    // Writing again counts on from where it stood.
    if (seen === undefined) times.set(courseId, { since: Date.now(), until: null });
    else if (seen.until !== null) times.set(courseId, { since: seen.since + (Date.now() - seen.until), until: null });
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [courseId, isWriting]);
  const time = times.get(courseId);
  return time === undefined ? null : Math.max(0, Math.floor(((time.until ?? now) - time.since) / 1000));
}

/** Keeps the screen on while a model writes: a phone that sleeps cuts the calls. */
export function useWakeLock(isWriting: boolean): void {
  useEffect(() => {
    if (!isWriting || !('wakeLock' in navigator)) return;
    let held: WakeLockSentinel | null = null;
    let isOver = false;
    async function ask(): Promise<void> {
      try {
        const sentinel = await navigator.wakeLock.request('screen');
        if (isOver) await sentinel.release();
        else held = sentinel;
      } catch {
        // The browser says no, for example on a low battery. The writing goes on.
      }
    }
    // The browser lets the lock go when the page is hidden.
    const askAgain = (): void => {
      if (document.visibilityState === 'visible') void ask();
    };
    void ask();
    document.addEventListener('visibilitychange', askAgain);
    return () => {
      isOver = true;
      document.removeEventListener('visibilitychange', askAgain);
      void held?.release();
    };
  }, [isWriting]);
}

/** Calls `go` once the network is back. */
export function useWhenOnline(isWaiting: boolean, go: () => void): void {
  useEffect(() => {
    if (!isWaiting) return;
    window.addEventListener('online', go);
    return () => window.removeEventListener('online', go);
  }, [isWaiting, go]);
}
