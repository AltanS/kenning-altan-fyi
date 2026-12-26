/**
 * Copies the TinyBase database of the old build into this store.
 *
 * It runs at every start, before anything else reads the store. An old tab can stay open for days, and after a
 * rollback the old build is back for good. Both go on writing to the old database, so one copy is not enough.
 * The hashes of the rows that were copied make the second start cheap, and only a row that is new since then is
 * copied again. What was copied stays in the old database too, so a rollback finds it there.
 *
 * WHOSE WORDS THEY ARE, NOBODY CAN SEE. The old database holds no name, and on a shared device anybody may have
 * written the last rows. They go to the account of this browser only while no other one can have been here:
 * nobody has signed out, no other account has a database, no account has ended, nothing was erased. In every
 * other case they are left over, and the next reader is asked (left-over.ts). A reader without an account still
 * sees them.
 *
 * What the reader erases goes from the old database as well. An old tab that is still open can write it back, so
 * each start takes it out again. What was never copied, and is newer than the Erase, stays and is copied.
 */
import type { FoldCard } from '#app/lib/tutor/types';
import { hasAccountDatabase, inside } from './account-databases';
import type { Clock } from './clock';
import { LEFT_OVER_DATABASE } from './databases';
import { ASIDE, type KenningDb } from './db';
import { fillLanguages } from './item-languages';
import { parseKv } from './kv-values';
import { cellsOf, lastChange, readOldDatabase, takeOutOldRows, type OldCell, type OldContent, type OldText } from './legacy-file';
import { readOldRows, type OldRows } from './legacy-rows';
import { addOldRows, tablesOf } from './old-rows';
import { isLeftOver, readOwner } from './owner';
import type { KvValues } from './ports';

/** What the old build left outside of its database, and where its rows go. */
export interface OldBuild {
  /** Whose rows the old database holds, and whether sync was paused. null when nobody was signed in. */
  account: () => { userId: number; pause: KvValues['syncPause'] } | null;
  /** When the reader last erased this browser. Epoch ms, null: never. */
  erasedAt: () => number | null;
  /** The first database of this browser. The old rows belong to that one. Absent: the one that is open. */
  first?: string;
}

export interface MigrateDeps {
  /** The one that is open. */
  db: KenningDb;
  clock: Clock;
  fold: FoldCard;
  oldBuild: OldBuild;
}

/** Preferences of the old build that go on, when this one has none yet. */
const VALUES = ['lastExportAt', 'nudgeShownOn', 'sourceLanguage', 'targetLanguage'] as const;

export async function migrateOldDatabase({ db, clock, fold, oldBuild }: MigrateDeps): Promise<void> {
  const old = await readOldDatabase();
  const cells = old === null ? [] : cellsOf(old);
  if (old === null || cells.length === 0) return;

  const { first = db.name } = oldBuild;
  const erasedAt = oldBuild.erasedAt();
  await within({ db, name: first }, async (firstDb) => {
    const known = await readKnown(firstDb);
    const isErased = (cell: OldCell): boolean => known.erased.has(cell.hash) || (erasedAt !== null && (lastChange(cell) ?? Infinity) <= erasedAt);
    const kept = cells.filter((cell) => !isErased(cell));
    const fresh = kept.filter(({ hash }) => !known.copied.has(hash));
    if (fresh.length > 0) {
      // Before the transaction, because the ids of the searches come from crypto.subtle, and a transaction
      // does not wait for that.
      const copy: Copy = { clock, fold, old, fresh, rows: await rowsOf({ db, fresh }) };
      await copyFresh({ db, firstDb, copy, account: oldBuild.account(), wasErased: erasedAt !== null, hashes: kept.map(({ hash }) => hash) });
    }
    // Last, so that it can never take the place of a copy.
    if (kept.length < cells.length) await takeOutOldRows({ isErased });
  });
}

interface CopyFresh {
  /** The one that is open. */
  db: KenningDb;
  firstDb: KenningDb;
  copy: Copy;
  account: ReturnType<OldBuild['account']>;
  wasErased: boolean;
  /** Of every row that the old database holds now. */
  hashes: string[];
}

async function copyFresh({ db, firstDb, copy, account, wasErased, hashes }: CopyFresh): Promise<void> {
  const goesTo = await placeOf({ db: firstDb, account, wasErased });
  if (goesTo === 'beside') {
    await within({ db, name: LEFT_OVER_DATABASE }, (leftOver) =>
      leftOver.transaction('rw', tablesOf(leftOver), async () => {
        await copyInto({ ...copy, db: leftOver });
        await askAgain(leftOver);
      }),
    );
  }
  await firstDb.transaction('rw', tablesOf(firstDb), async () => {
    const { copied } = await readKnown(firstDb);
    // Another tab has done it in the meantime.
    if (copy.fresh.every(({ hash }) => copied.has(hash))) return;
    if (goesTo !== 'beside') await copyInto({ ...copy, db: firstDb });
    if (goesTo === 'first-left-over') await askAgain(firstDb);
    if (goesTo === 'account') await nameOwner({ db: firstDb, account });
    await firstDb.kv.put({ key: 'legacyCopied', value: hashes });
  });
}

/** Also an account that left the words of before. It was not asked about these. */
async function askAgain(db: KenningDb): Promise<void> {
  await db.kv.put({ key: 'leftOver', value: { leftBy: [] } });
}

/** The open database is there already, and while it opens, this handle is the only one that works. */
function within<T>({ db, name }: { db: KenningDb; name: string }, work: (db: KenningDb) => Promise<T>): Promise<T> {
  return db.name === name ? work(db) : inside(name, work);
}

async function readKnown(first: KenningDb): Promise<{ copied: ReadonlySet<string>; erased: ReadonlySet<string> }> {
  const [copied, erased] = await Promise.all([first.kv.get('legacyCopied'), first.kv.get('legacyErased')]);
  return { copied: new Set(parseKv('legacyCopied', copied?.value) ?? []), erased: new Set(parseKv('legacyErased', erased?.value) ?? []) };
}

/**
 * The reader deletes what was copied, so it goes from the old database too, at the next copy. What was never
 * copied stays there. Nobody was told about it yet.
 */
export async function eraseCopiedRows(first: string): Promise<void> {
  await inside(first, (db) =>
    db.transaction('rw', db.kv, async () => {
      const { copied, erased } = await readKnown(db);
      await db.kv.put({ key: 'legacyErased', value: [...new Set([...erased, ...copied])] });
      await db.kv.put({ key: 'legacyCopied', value: [] });
    }),
  );
}

async function rowsOf({ db, fresh }: { db: KenningDb; fresh: readonly OldCell[] }): Promise<OldRows> {
  const record = await db.kv.get('deviceId');
  const deviceId = parseKv('deviceId', record?.value);
  if (deviceId === undefined) throw new Error('The store has no device id.');
  const tables = new Map<string, OldText[]>();
  for (const { isBroken, table, id, text } of fresh) {
    if (!isBroken) tables.set(table, [...(tables.get(table) ?? []), { id, text }]);
  }
  return readOldRows({ tables, source: ASIDE.oldDatabase, deviceId });
}

interface Copy {
  clock: Clock;
  fold: FoldCard;
  old: OldContent;
  fresh: readonly OldCell[];
  rows: OldRows;
}

/** Call it inside a read-write transaction on {@link tablesOf}. */
async function copyInto({ db, clock, fold, old, fresh, rows }: Copy & { db: KenningDb }): Promise<void> {
  for (const key of VALUES) {
    const value = parseKv(key, old.values.get(key));
    const mine = await db.kv.get(key);
    if (value !== undefined && mine === undefined) await db.kv.put({ key, value });
  }
  await addOldRows({ db, clock, rows, from: 'old-database' });
  await db.quarantine.bulkPut(fresh.filter(({ isBroken }) => isBroken).map(({ table, id, text }) => ({ source: `${ASIDE.oldDatabase}:${table}`, id, text })));
  await fillLanguages({ db, clock, fold });
}

interface Whose {
  /** The first database of this browser. */
  db: KenningDb;
  account: ReturnType<OldBuild['account']>;
}

/**
 * Where the new rows of the old database go.
 *
 *   'account'          into the first database, which is of this account.
 *   'guest'            into the first database. Nobody has ever signed in here.
 *   'first-left-over'  into the first database, which has no owner. The next account is asked about it.
 *   'beside'           into a database of their own. The first one is somebody's.
 */
type Place = 'account' | 'guest' | 'first-left-over' | 'beside';

async function placeOf({ db, account, wasErased }: Whose & { wasErased: boolean }): Promise<Place> {
  if (await isLeftOver(db)) return 'first-left-over';
  const owner = await readOwner(db);
  const wasLeft = (await db.kv.get('wasLeft')) !== undefined;
  const canBeOthers = wasErased || wasLeft || (await hasAccountDatabase());
  if (account === null) {
    if (owner !== null) return 'beside';
    return canBeOthers ? 'first-left-over' : 'guest';
  }
  const isOwner = owner === null || owner === account.userId;
  // Signed out, and somebody else signed in: in both cases the hint is not who writes.
  const isHere = account.pause === null || account.pause.reason === 'expired' || (account.pause.reason === 'other-account' && owner === null);
  return isOwner && isHere && !canBeOthers ? 'account' : 'beside';
}

/** Without an owner the rows would go to whoever signs in next. */
async function nameOwner({ db, account }: Whose): Promise<void> {
  if (account === null || (await readOwner(db)) !== null) return;
  await db.kv.put({ key: 'ownerUserId', value: account.userId });
  if (account.pause !== null) await db.kv.put({ key: 'syncPause', value: account.pause });
}
