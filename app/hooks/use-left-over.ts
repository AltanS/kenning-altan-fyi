/**
 * The words that are left over on this device, for the question at the top of the app and for Settings.
 * Read after the page is there and after each answer. Nothing watches the databases that are closed.
 */
import { useEffect, useState } from 'react';

import { reportError } from '#app/lib/report-error';
import type { LeftOver } from '#app/lib/store/account-databases';
import type { LeftOverWords } from '#app/lib/sync/client/left-over-words';

/** null: nothing is read, because nobody would see it. */
export function useLeftOver(words: Pick<LeftOverWords, 'find' | 'subscribe'> | null): readonly LeftOver[] {
  const [found, setFound] = useState<readonly LeftOver[]>([]);

  useEffect(() => {
    if (words === null) return;
    const { find, subscribe } = words;
    let isCurrent = true;
    async function read(): Promise<void> {
      try {
        const next = await find();
        if (isCurrent) setFound(next);
      } catch (cause) {
        reportError(cause, { operation: 'find-left-over' });
      }
    }
    void read();
    const stop = subscribe(() => void read());
    return () => {
      isCurrent = false;
      stop();
    };
  }, [words]);

  return found;
}

/** How many words it is about. 0: there are only notes, lists or answers. */
export function countWords(leftOver: readonly LeftOver[]): number {
  return leftOver.reduce((sum, { words }) => sum + words, 0);
}
