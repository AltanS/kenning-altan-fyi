/**
 * The words of other accounts that are closed on this device, because their account is signed out here.
 *
 * Their owner can have deleted that account somewhere else, and never sign in here again. Then no page would
 * ever speak of these words. So Settings says that they are here, and nothing about whose they are, how many
 * or what: on a shared device the next reader must not learn that.
 */
import { closedDatabases } from '#app/lib/store/account-databases';
import { OPEN_DATABASE } from '#app/lib/store/app-device';
import { noteOwner } from '#app/lib/store/databases';
import { emptyForGood } from './keep-data-without-account';
import { withSyncLock } from './lock';

export interface ClosedWords {
  areHere(): Promise<boolean>;
  /** Only from this browser. What their accounts do not have yet is lost. */
  remove(): Promise<void>;
}

export interface ClosedWordsDeps {
  /** The database of this page. */
  open: string;
  empty: (name: string) => Promise<void>;
}

export function createClosedWords({ open, empty }: ClosedWordsDeps): ClosedWords {
  return {
    areHere: async () => (await closedDatabases(open)).length > 0,
    remove: () =>
      withSyncLock(async () => {
        for (const name of await closedDatabases(open)) {
          await empty(name);
          noteOwner({ name, userId: null });
        }
      }),
  };
}

export const closedWords: ClosedWords = createClosedWords({ open: OPEN_DATABASE, empty: (name) => emptyForGood(name) });
