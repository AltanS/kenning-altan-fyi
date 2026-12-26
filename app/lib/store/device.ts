/** Whose rows these are, how many are unsent, and the one wipe. */
import { Dexie } from 'dexie';

import { SYNC_COLLECTIONS } from '#app/lib/sync/wire';
import type { KenningDb } from './db';
import { parseOwner } from './kv-values';
import type { Device } from './ports';
import { adoptedOwner } from './saved-row';
import { StoreError } from './store-error';

/** The TinyBase databases of the old build. If one survived Erase, the next start would copy its rows back. */
const OLD_DATABASES = ['translate-primary', 'translate-outbox'] as const;

/** A tab that will not let go blocks a delete without an end. After this long, Erase says so. */
const DELETE_TIMEOUT_MS = 2000;

export interface DexieDeviceDeps {
  db: KenningDb;
  /** Databases of other modules that Erase deletes too. */
  alsoErase: readonly string[];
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
    detach: async () => {
      const synced = SYNC_COLLECTIONS.map((name) => db.table(name));
      await db.transaction('rw', [...synced, db.kv], async () => {
        for (const table of synced) await table.toCollection().modify(markUnsent);
        // The cursor and the pause belong to the account that is gone. The other sync values name their user.
        await db.kv.bulkDelete(['ownerUserId', 'syncCursor', 'syncPause']);
      });
    },
    unsentCount: async () => {
      const counts = await Promise.all(SYNC_COLLECTIONS.map((name) => db.table(name).where('dirty').equals(1).count()));
      return counts.reduce((sum, count) => sum + count, 0);
    },
    erase: async () => {
      // The store itself goes last. If another database is blocked, nothing of the store is gone yet and
      // the reader can close the other tab and erase again.
      for (const name of [...OLD_DATABASES, ...alsoErase]) await withinTimeout({ name, work: Dexie.delete(name) });
      await withinTimeout({ name: db.name, work: db.delete() });
    },
  };
}

async function readOwner(db: KenningDb): Promise<number | null> {
  const record = await db.kv.get('ownerUserId');
  return parseOwner(record?.value);
}

/** The next account has seen none of these rows, and a refusal by the last one says nothing about it. */
function markUnsent(row: { dirty?: 1; refused?: string }): void {
  row.dirty = 1;
  delete row.refused;
}

async function withinTimeout({ name, work }: { name: string; work: Promise<void> }): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      reject(new StoreError({ kind: 'erase-blocked', message: `Another tab still holds the database "${name}".` }));
    }, DELETE_TIMEOUT_MS);
  });
  try {
    await Promise.race([work, timeout]);
  } finally {
    clearTimeout(timer);
  }
}
