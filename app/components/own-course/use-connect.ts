/** Leaves for OpenRouter, and comes back to `back`. */
import { useState } from 'react';

import { startConnect } from '#app/lib/own-course/connect';
import { reportError } from '#app/lib/report-error';

export function useConnect({ back, stay }: { back: string; stay: boolean }) {
  const [failed, setFailed] = useState<'offline' | 'failed' | null>(null);
  const [isLeaving, setIsLeaving] = useState(false);

  async function leave(): Promise<void> {
    if (!navigator.onLine) {
      setFailed('offline');
      return;
    }
    setFailed(null);
    setIsLeaving(true);
    try {
      window.location.assign(await startConnect({ origin: window.location.origin, stay, back }));
    } catch (cause) {
      reportError(cause, { operation: 'start-connect' });
      setFailed('failed');
      setIsLeaving(false);
    }
  }

  return { connect: () => void leave(), failed, isLeaving };
}
