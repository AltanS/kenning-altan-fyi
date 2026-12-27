/**
 * Whether the words of the old build came over. When they did not, the shell says so. An empty notebook
 * without a word would look as if everything was gone.
 */
import { reportError } from '#app/lib/report-error';
import type { KenningDb } from './db';
import { dumpOldDatabase, OldDatabaseLateError } from './legacy-file';

export interface OldWords {
  hasFailed(): boolean;
  /** Calls back when that changes. Returns the function that stops it. */
  subscribe(onChange: () => void): () => void;
  /** Throws when it fails again. */
  copyAgain(): Promise<void>;
  /** The old database as text, as it is. null when there is none. */
  dump(): Promise<string | null>;
}

export interface OldWordsDeps {
  copy: (db: KenningDb) => Promise<void>;
  /** The store of the page, once it is open. */
  db: () => KenningDb;
}

export function createOldWords({ copy, db }: OldWordsDeps) {
  let hasFailed = false;
  const listeners = new Set<() => void>();

  function settle(failed: boolean): void {
    if (failed === hasFailed) return;
    hasFailed = failed;
    for (const listener of listeners) listener();
  }

  async function copyAgain(): Promise<void> {
    await copy(db());
    settle(false);
  }

  /** The browser was only slow. So the words come in without the reader, and the shell says no longer that they are missing. */
  async function copyWhenAnswered({ answer }: OldDatabaseLateError): Promise<void> {
    try {
      await answer;
      await copyAgain();
    } catch (cause) {
      reportError(cause, { scope: 'store-migration' });
    }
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
        if (cause instanceof OldDatabaseLateError) void copyWhenAnswered(cause);
      }
    },
    forReader: {
      hasFailed: () => hasFailed,
      subscribe: (onChange) => {
        listeners.add(onChange);
        return () => {
          listeners.delete(onChange);
        };
      },
      copyAgain,
      dump: () => dumpOldDatabase(),
    } satisfies OldWords,
  };
}
