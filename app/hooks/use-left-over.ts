/**
 * The words that are left over on this device, for the question at the top of the app and for Settings.
 * Read after the page is there and after each answer. Nothing watches the databases that are closed.
 */
import { useEffect, useState } from 'react';

import { reportError } from '#app/lib/report-error';
import type { LeftOver } from '#app/lib/store/account-databases';
import type { ReaderCounts } from '#app/lib/store/reader-counts';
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

/** What it is about. All zero when nothing of it can be counted. */
export function addUp(leftOver: readonly LeftOver[]): ReaderCounts {
  const total: ReaderCounts = { words: 0, lists: 0, notes: 0, courses: 0, answers: 0 };
  for (const { words, lists, notes, courses, answers } of leftOver) {
    total.words += words;
    total.lists += lists;
    total.notes += notes;
    total.courses += courses;
    total.answers += answers;
  }
  return total;
}
