/** Finds, makes and counts the databases of the other accounts in this browser (databases.ts). */
import { SYNC_COLLECTIONS } from '#app/lib/sync/wire';
import { accountDatabase, isStoreDatabase, readDatabases } from './databases';
import { KenningDb } from './db';
import { databaseExists } from './delete-database';
import { readOwner } from './owner';
import { STORE_NAME } from './ports';
import { adoptedOwner, UNSENT } from './saved-row';

/** Every database of the store in this browser. */
export async function storeDatabases(): Promise<string[]> {
  // Missing in old browsers. The register then names those that it knows.
  const listed = (await globalThis.indexedDB?.databases?.()) ?? [];
  const { open, owners } = readDatabases();
  const names = new Set([...listed.map(({ name }) => name ?? ''), STORE_NAME, open, ...Object.keys(owners)]);
  const found: string[] = [];
  for (const name of names) {
    if (isStoreDatabase(name) && (await databaseExists(name))) found.push(name);
  }
  return found;
}

/** The database that this account has here already. null when it has none. */
export async function findDatabaseOf({ userId, except }: { userId: number; except: string }): Promise<string | null> {
  // The two that need no register come first, so that most of the time one look is enough.
  const names = new Set([accountDatabase(userId), ...(await storeDatabases())]);
  for (const name of names) {
    if (name === except || !(await databaseExists(name))) continue;
    if ((await inside(name, readOwner)) === userId) return name;
  }
  return null;
}

/** Makes an empty one. The owner is in it before anything else is. */
export async function makeDatabaseFor(userId: number): Promise<string> {
  const name = accountDatabase(userId);
  await inside(name, (db) =>
    db.transaction('rw', db.kv, async () => {
      await db.kv.put({ key: 'ownerUserId', value: adoptedOwner({ current: await readOwner(db), userId }) });
    }),
  );
  return name;
}

export interface OtherAccounts {
  count: number;
  /** Their changes that no server has. */
  unsent: number;
}

/** What Erase deletes beside the open database. An empty database is nobody's loss, so it does not count. */
export async function countOthers(open: string): Promise<OtherAccounts> {
  const others: number[] = [];
  for (const name of (await storeDatabases()).filter((each) => each !== open)) {
    const { hasContent, unsent } = await inside(name, contentOf);
    if (hasContent) others.push(unsent);
  }
  return { count: others.length, unsent: others.reduce((sum, unsent) => sum + unsent, 0) };
}

async function contentOf(db: KenningDb): Promise<{ hasContent: boolean; unsent: number }> {
  const rows = await Promise.all(SYNC_COLLECTIONS.map((name) => db.table(name).count()));
  return { hasContent: rows.some((count) => count > 0), unsent: await countUnsent(db) };
}

/** Also what the server refused: it is only here. */
export async function countUnsent(db: KenningDb): Promise<number> {
  const counts = await Promise.all(SYNC_COLLECTIONS.map((name) => db.table(name).where('dirty').aboveOrEqual(UNSENT).count()));
  return counts.reduce((sum, count) => sum + count, 0);
}

/** Opens a database that is not the one of this page, and lets go of it again. */
async function inside<T>(name: string, work: (db: KenningDb) => Promise<T>): Promise<T> {
  const db = new KenningDb({ name });
  try {
    return await work(db);
  } finally {
    db.close();
  }
}
