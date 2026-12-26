/**
 * The words of other accounts that are closed on this device, because their account is signed out here.
 *
 * Their owner can have deleted that account somewhere else, and never sign in here again. Then no page would
 * ever speak of these words. So Settings says that they are here, and nothing about whose they are or what: on a
 * shared device the next reader must not learn that. Only the question before they are deleted has a number,
 * the changes that would be lost for good.
 */
import { closedDatabases, countUnsent, inside } from '#app/lib/store/account-databases';
import { OPEN_DATABASE } from '#app/lib/store/app-device';
import { noteOwner, readDatabases } from '#app/lib/store/databases';
import { emptyForGood } from './keep-data-without-account';
import { withSyncLock } from './lock';

export interface ClosedWords {
  areHere(): Promise<boolean>;
  /** How many changes in them no server has, also what a server refused. `remove` loses these. Ask for it right before. */
  unsentCount(): Promise<number>;
  /** Only from this browser. What their accounts do not have yet is lost. */
  remove(): Promise<void>;
}

export interface ClosedWordsDeps {
  /** The database of this page. */
  open: string;
  empty: (name: string) => Promise<void>;
}

export function createClosedWords({ open, empty }: ClosedWordsDeps): ClosedWords {
  /**
   * Another tab can have opened the database of another account, and this page only hears of it later. That one
   * is not closed any more. The one of this page is its reader's own, also when it is not the open one now.
   */
  async function closed(): Promise<string[]> {
    const names = await closedDatabases(open);
    const openNow = readDatabases().open;
    return names.filter((name) => name !== openNow);
  }

  return {
    areHere: async () => (await closed()).length > 0,
    unsentCount: async () => {
      const counts = await Promise.all((await closed()).map((name) => inside(name, countUnsent)));
      return counts.reduce((sum, count) => sum + count, 0);
    },
    remove: () =>
      withSyncLock(async () => {
        // Inside the lock, because a sign-in in another tab holds the same one while it opens a database.
        for (const name of await closed()) {
          await empty(name);
          noteOwner({ name, userId: null });
        }
      }),
  };
}

export const closedWords: ClosedWords = createClosedWords({ open: OPEN_DATABASE, empty: (name) => emptyForGood(name) });
