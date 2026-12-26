/** Whose rows these are, how many are only here, and the one wipe. */
import { reportError } from '#app/lib/report-error';
import { SYNC_COLLECTIONS } from '#app/lib/sync/wire';
import { countOthers, countUnsent } from './account-databases';
import type { KenningDb } from './db';
import { assertDeletable, deleteDatabase } from './delete-database';
import { letGo } from './left-over';
import { OLD_DATABASES } from './legacy-file';
import { isLeftOver, readOwner } from './owner';
import type { Device } from './ports';
import { adoptedOwner, REFUSED } from './saved-row';
import { StoreError } from './store-error';

export interface DexieDeviceDeps {
  db: KenningDb;
  /** Names the databases of other modules that Erase deletes too. Asked when Erase runs. */
  alsoErase: () => Promise<readonly string[]>;
}

export function dexieDevice({ db, alsoErase }: DexieDeviceDeps): Device {
  return {
    owner: () => readOwner(db),
    adopt: async (userId) => {
      await db.transaction('rw', db.kv, async () => {
        if (await isLeftOver(db)) throw new StoreError({ kind: 'other-owner', message: 'The words here are left over. No account takes them over unasked.' });
        const owner = adoptedOwner({ current: await readOwner(db), userId });
        await db.kv.put({ key: 'ownerUserId', value: owner });
      });
    },
    detach: () => letGo(db),
    isLeftOver: async () => isLeftOver(db),
    unsentCount: async () => countUnsent(db),
    refusedCount: async () => {
      const refused = await Promise.all(
        SYNC_COLLECTIONS.map((name) => db.table<{ refused?: string }>(name).where('dirty').equals(REFUSED).toArray()),
      );
      const reasons = refused.flat().map((row) => row.refused);
      const tooLong = reasons.filter((reason) => reason === 'too-large').length;
      return { tooLong, unreadable: reasons.length - tooLong };
    },
    otherAccounts: async () => countOthers(db.name),
    erase: async () => {
      const others = [...new Set([...OLD_DATABASES, ...(await alsoErase())])].filter((name) => name !== db.name);
      // Every database is tried before one goes, so an Erase that fails has erased nothing. The store is
      // tried last, because that closes it in every other tab.
      for (const name of others) await assertDeletable(name);
      db.close({ disableAutoOpen: true });
      try {
        await assertDeletable(db.name);
      } catch (cause) {
        // Not awaited. The browser opens it again behind the trial, when the other tab has let go. Until then
        // the calls of this tab wait. Erase has to say now that the other tab is in the way.
        void reopen(db);
        throw cause;
      }
      for (const name of [...others, db.name]) await deleteDatabase(name);
    },
  };
}

async function reopen(db: KenningDb): Promise<void> {
  try {
    await db.open();
  } catch (cause) {
    reportError(cause, { scope: 'store-erase' });
  }
}
