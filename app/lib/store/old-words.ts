/**
 * Whether the words of the old build came over. When they did not, the shell says so. An empty notebook
 * without a word would look as if everything was gone.
 */
import { reportError } from '#app/lib/report-error';
import type { KenningDb } from './db';
import { dumpOldDatabase } from './legacy-file';

export interface OldWords {
  hasFailed(): boolean;
  /** Calls back when that changes. Returns the function that stops it. */
  subscribe(onChange: () => void): () => void;
  /** Throws when it fails again. */
  copyAgain(): Promise<void>;
  /** The old database as text, as it is. null when there is none. */
  dump(): Promise<string | null>;
}

export function createOldWords(copy: (db: KenningDb) => Promise<void>) {
  let hasFailed = false;
  const listeners = new Set<() => void>();

  function settle(failed: boolean): void {
    if (failed === hasFailed) return;
    hasFailed = failed;
    for (const listener of listeners) listener();
  }

  return {
    /** While the database opens. It never throws, because the reader must still get at the rows that are here. */
    copyInto: async (opened: KenningDb): Promise<void> => {
      try {
        await copy(opened);
        settle(false);
      } catch (cause) {
        reportError(cause, { scope: 'store-migration' });
        settle(true);
      }
    },
    forReader: (db: () => KenningDb): OldWords => ({
      hasFailed: () => hasFailed,
      subscribe: (onChange) => {
        listeners.add(onChange);
        return () => {
          listeners.delete(onChange);
        };
      },
      copyAgain: async () => {
        await copy(db());
        settle(false);
      },
      dump: () => dumpOldDatabase(),
    }),
  };
}
