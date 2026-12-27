/** Finds, makes and counts the databases of this browser beside the one of the page (databases.ts). */
import { SYNC_COLLECTIONS } from '#app/lib/sync/wire';
import { accountDatabase, isAccountDatabase, isStoreDatabase, LEFT_OVER_DATABASE, readDatabases } from './databases';
import { KenningDb } from './db';
import { databaseExists } from './delete-database';
import { emptyDatabase, letGo, markLeft, readRemains, type Remains } from './left-over';
import { listDatabases } from './listed-databases';
import { isLeftOver, readOwner } from './owner';
import { STORE_NAME } from './ports';
import { adoptedOwner, compareIds, UNSENT } from './saved-row';

/** Every database of the store in this browser. */
export async function storeDatabases(): Promise<string[]> {
  const listed = await listDatabases();
  if (listed !== null) return [...listed].filter((name) => isStoreDatabase(name));
  // An old browser. The register names those that it knows.
  const { open, owners } = readDatabases();
  const names = new Set([STORE_NAME, LEFT_OVER_DATABASE, open, ...Object.keys(owners)]);
  const found: string[] = [];
  for (const name of names) {
    if (isStoreDatabase(name) && (await databaseExists(name))) found.push(name);
  }
  return found;
}

/** Whether a second account has ever been here. */
export async function hasAccountDatabase(): Promise<boolean> {
  return (await storeDatabases()).some((name) => isAccountDatabase(name));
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
      // The name holds the id. So what is left over in it is of this account, which the server had lost for a while.
      await db.kv.delete('leftOver');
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
    const { hasContent, isNobodys, unsent } = await inside(name, contentOf);
    if (hasContent && !isNobodys) others.push(unsent);
  }
  return { count: others.length, unsent: others.reduce((sum, unsent) => sum + unsent, 0) };
}

async function contentOf(db: KenningDb): Promise<{ hasContent: boolean; isNobodys: boolean; unsent: number }> {
  const rows = await Promise.all(SYNC_COLLECTIONS.map((name) => db.table(name).count()));
  return { hasContent: rows.some((count) => count > 0), isNobodys: await isLeftOver(db), unsent: await countUnsent(db) };
}

/** Also what the server refused: it is only here. */
export async function countUnsent(db: KenningDb): Promise<number> {
  const counts = await Promise.all(SYNC_COLLECTIONS.map((name) => db.table(name).where('dirty').aboveOrEqual(UNSENT).count()));
  return counts.reduce((sum, count) => sum + count, 0);
}

/** A database with words that belong to no account any more. */
export interface LeftOver extends Remains {
  name: string;
  /** It is the one of this page, so the reader sees these words. */
  isOpen: boolean;
}

/** In the order of their names, the same on every page. */
export async function findLeftOver(open: string): Promise<LeftOver[]> {
  const found: LeftOver[] = [];
  for (const name of (await storeDatabases()).toSorted(compareIds)) {
    const remains = await inside(name, async (db) => ((await isLeftOver(db)) ? readRemains(db) : null));
    if (remains !== null && !remains.isEmpty) found.push({ ...remains, name, isOpen: name === open });
  }
  return found;
}

/** With words of an account, and not the one of this page. */
export async function closedDatabases(open: string): Promise<string[]> {
  const found: string[] = [];
  for (const name of (await storeDatabases()).filter((each) => each !== open)) {
    if (await inside(name, async (db) => !(await isLeftOver(db)) && !(await readRemains(db)).isEmpty)) found.push(name);
  }
  return found;
}

/**
 * Whether the next account takes over what a guest wrote here, unasked (app/lib/sync/client/open-account.ts).
 * With words of another account in this browser nobody can say so before the sign-in.
 */
export async function hasGuestWords(open: string): Promise<boolean> {
  if (!(await databaseExists(open))) return false;
  const areHere = await inside(open, async (db) => {
    if ((await readOwner(db)) !== null || (await isLeftOver(db))) return false;
    return !(await readRemains(db)).isEmpty;
  });
  return areHere && (await closedDatabases(open)).length === 0;
}

/**
 * The database for a page that is nobody's, while the first one belongs to an account. Whoever signs in next
 * is asked about what is written there.
 */
export async function makeNobodysDatabase(): Promise<string> {
  await inside(LEFT_OVER_DATABASE, (db) =>
    db.transaction('rw', db.kv, async () => {
      if (!(await isLeftOver(db))) await db.kv.put({ key: 'leftOver', value: { leftBy: [] } });
    }),
  );
  return LEFT_OVER_DATABASE;
}

export function letGoOf(name: string): Promise<void> {
  return inside(name, letGo);
}

export function emptyDatabaseOf(name: string): Promise<void> {
  return inside(name, emptyDatabase);
}

export function leaveDatabase({ name, userId }: { name: string; userId: number }): Promise<void> {
  return inside(name, (db) => markLeft(db, userId));
}

/** Opens a database, most of the time not the one of this page, and lets go of it again. */
export async function inside<T>(name: string, work: (db: KenningDb) => Promise<T>): Promise<T> {
  const db = new KenningDb({ name });
  try {
    return await work(db);
  } finally {
    db.close();
  }
}
