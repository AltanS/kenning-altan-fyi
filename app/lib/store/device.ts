/** Whose rows these are, how many are only here, and the one wipe. */
import { reportError } from '#app/lib/report-error';
import { SYNC_COLLECTIONS } from '#app/lib/sync/wire';
import { countOthers, countUnsent } from './account-databases';
import type { KenningDb } from './db';
import { assertDeletable, deleteDatabase } from './delete-database';
import { OLD_DATABASES } from './legacy-file';
import { readOwner } from './owner';
import type { Device } from './ports';
import { adoptedOwner, forNextAccount, isLive, REFUSED, ROW_COLLECTIONS, UNSENT } from './saved-row';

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
        const owner = adoptedOwner({ current: await readOwner(db), userId });
        await db.kv.put({ key: 'ownerUserId', value: owner });
      });
    },
    detach: () => detach(db),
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

async function detach(db: KenningDb): Promise<void> {
  const synced = SYNC_COLLECTIONS.map((name) => db.table(name));
  await db.transaction('rw', [...synced, db.kv], async () => {
    for (const name of ROW_COLLECTIONS) {
      const table = db.synced(name);
      const rows = await table.toArray();
      // What the last account deleted is none of the next one's business: with an id made from content, the
      // tombstone would delete a row of that account.
      await table.bulkDelete(rows.filter((row) => !isLive(row)).map((row) => row.id));
      await table.bulkPut(rows.filter((row) => isLive(row)).map((row) => forNextAccount(row)));
    }
    await db.reviews.toCollection().modify((event) => {
      event.dirty = UNSENT;
      delete event.refused;
    });
    // The cursor and the pause belong to the account that is gone. The other sync values name their user.
    await db.kv.bulkDelete(['ownerUserId', 'syncCursor', 'syncPause']);
  });
}
