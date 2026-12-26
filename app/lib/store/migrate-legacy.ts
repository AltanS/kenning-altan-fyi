/**
 * Copies the TinyBase database of the old build into this store.
 *
 * It runs at every start, before anything else reads the store. An old tab can stay open for days and
 * goes on writing to the old database, so one copy is not enough. The fingerprint makes the second start cheap.
 * The old database is only read, so a rollback finds it as it was.
 *
 * It is copied into one database only: the first one of this browser, and only for the account that the old
 * build names (app-device.ts). Erase is the one thing that deletes it. An old tab can bring it back after
 * that, and then it is deleted again and never copied.
 */
import { reportError } from '#app/lib/report-error';
import type { FoldCard } from '#app/lib/tutor/types';
import type { Clock } from './clock';
import { ASIDE, type KenningDb } from './db';
import { deleteDatabase } from './delete-database';
import { isLeftOver, readOwner } from './owner';
import { fillLanguages } from './item-languages';
import { parseKv } from './kv-values';
import { fingerprintOf, OLD_DATABASES, readOldDatabase, type OldContent } from './legacy-file';
import { readOldRows, type OldRows } from './legacy-rows';
import { mergeRows } from './merge-rows';
import { isNewer, type KvValues, type StampRef } from './ports';
import type { RowSource } from './saved-row';

/** What the old build left outside of its database. */
export interface OldBuild {
  /** Whose rows the old database holds, and whether sync was paused. null when nobody was signed in. */
  account: () => { userId: number; pause: KvValues['syncPause'] } | null;
  /** The reader has erased this browser once. */
  wasErased: () => boolean;
}

export interface MigrateDeps {
  db: KenningDb;
  clock: Clock;
  fold: FoldCard;
  oldBuild: OldBuild;
}

/** Preferences of the old build that go on, when this one has none yet. */
const VALUES = ['lastExportAt', 'nudgeShownOn', 'sourceLanguage', 'targetLanguage'] as const;

export async function migrateOldDatabase({ db, clock, fold, oldBuild }: MigrateDeps): Promise<void> {
  if (oldBuild.wasErased()) {
    // Not awaited. While an old tab holds the database, the browser keeps the request until that tab closes.
    void deleteOldDatabases();
    return;
  }
  const old = await readOldDatabase();
  if (old === null) return;
  const fingerprint = fingerprintOf(old);
  const record = await db.transaction('r', db.kv, async () => db.kv.bulkGet(['legacyFingerprint', 'deviceId']));
  if (record[0]?.value === fingerprint) return;
  const deviceId = parseKv('deviceId', record[1]?.value);
  if (deviceId === undefined) throw new Error('The store has no device id.');
  // Before the transaction, because the ids of the searches come from crypto.subtle, and a transaction
  // does not wait for that.
  const rows = await readOldRows({ tables: old.tables, source: ASIDE.oldDatabase, deviceId });

  await db.transaction('rw', tablesOf(db), async () => {
    const known = await db.kv.get('legacyFingerprint');
    // Another tab has done it in the meantime.
    if (known?.value === fingerprint) return;
    if (await takesOver({ db, account: oldBuild.account() })) {
      await copyValues(db, old);
      await addOldRows({ db, clock, rows, from: 'old-database' });
      await db.quarantine.bulkPut(old.broken);
      await fillLanguages({ db, clock, fold });
    }
    await db.kv.put({ key: 'legacyFingerprint', value: fingerprint });
  });
}

/** Older than every stamp. */
const NO_STAMP: StampRef = { lamport: -1, deviceId: '' };

/** Every table that {@link addOldRows} and `fillLanguages` touch. */
export function tablesOf(db: KenningDb) {
  return [
    db.synced('lists'),
    db.synced('listItems'),
    db.synced('notes'),
    db.synced('favorites'),
    db.synced('history'),
    db.tallies(),
    db.reviews,
    db.cards,
    db.kv,
    db.quarantine,
  ];
}

/** Never throws. What an old tab still holds goes when that tab closes. */
export async function deleteOldDatabases(): Promise<void> {
  try {
    await Promise.all(OLD_DATABASES.map((name) => deleteDatabase(name)));
  } catch (cause) {
    reportError(cause, { scope: 'store-old-database' });
  }
}

export interface AddOldRows {
  db: KenningDb;
  clock: Clock;
  rows: OldRows;
  from: RowSource;
}

export async function addOldRows({ db, clock, rows, from }: AddOldRows): Promise<void> {
  for (const [collection, incoming] of rows.rows) await mergeRows({ db, clock, collection, rows: incoming, from });
  const mine: (StampRef | undefined)[] = await db.tallies().bulkGet(rows.tallies.map((tally) => tally.id));
  await db.tallies().bulkPut(rows.tallies.filter((tally, index) => isNewer(tally, mine[index] ?? NO_STAMP)));
  await db.quarantine.bulkPut(rows.unreadable);
}

/**
 * False when the old database belongs to somebody else than this store: to another account that signed in on
 * an old tab, or to a guest who came after the owner had signed out there. Those rows must not reach the
 * account of this store.
 */
async function takesOver({ db, account }: { db: KenningDb; account: ReturnType<OldBuild['account']> }): Promise<boolean> {
  const owner = await readOwner(db);
  if (owner !== null) return owner === account?.userId;
  if (account === null) return true;
  // The account came after the one that is gone. An owner here would hand it the words that are left over.
  if (await isLeftOver(db)) return false;
  // Without an owner the rows would go to whoever signs in next.
  await db.kv.put({ key: 'ownerUserId', value: account.userId });
  if (account.pause !== null) await db.kv.put({ key: 'syncPause', value: account.pause });
  return true;
}

async function copyValues(db: KenningDb, old: OldContent): Promise<void> {
  for (const key of VALUES) {
    const value = parseKv(key, old.values.get(key));
    const mine = await db.kv.get(key);
    if (value !== undefined && mine === undefined) await db.kv.put({ key, value });
  }
}
