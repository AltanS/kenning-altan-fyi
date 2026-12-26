/**
 * Copies the TinyBase database of the old build into this store.
 *
 * It runs at every start, before anything else reads the store. An old tab can stay open for days and
 * goes on writing to the old database, so one copy is not enough. The fingerprint makes the second start cheap.
 * The old database is only read. Erase is the one thing that deletes it, so a rollback finds it as it was.
 */
import type { FoldCard } from '#app/lib/tutor/types';
import type { KenningDb } from './db';
import { readOwner } from './device';
import { fillLanguages } from './item-languages';
import { parseKv } from './kv-values';
import { fingerprintOf, readOldDatabase, type OldContent } from './legacy-file';
import { readOldRows, type OldRows } from './legacy-rows';
import { mergeRows } from './merge-rows';
import { isNewer, type KvValues, type StampRef } from './ports';
import type { RowSource } from './saved-row';

/** What the old build left outside of its database. */
export interface OldBuild {
  /** Whose rows the old database holds, and whether sync was paused. null when nobody was signed in. */
  account: () => { userId: number; pause: KvValues['syncPause'] } | null;
  /** When this browser was last erased. An old tab can write rows from before that back. */
  erasedAt: () => number;
}

export interface MigrateDeps {
  db: KenningDb;
  fold: FoldCard;
  now: () => number;
  oldBuild: OldBuild;
}

/** Preferences of the old build that go on, when this one has none yet. */
const VALUES = ['lastExportAt', 'nudgeShownOn', 'sourceLanguage', 'targetLanguage'] as const;

export async function migrateOldDatabase({ db, fold, now, oldBuild }: MigrateDeps): Promise<void> {
  const old = await readOldDatabase();
  if (old === null) return;
  const fingerprint = fingerprintOf(old);
  const record = await db.transaction('r', db.kv, () => db.kv.bulkGet(['legacyFingerprint', 'deviceId']));
  if (record[0]?.value === fingerprint) return;
  const deviceId = parseKv('deviceId', record[1]?.value);
  if (deviceId === undefined) throw new Error('The store has no device id.');
  // Before the transaction, because the ids of the searches come from crypto.subtle, and a transaction
  // does not wait for that.
  const rows = since({ rows: await readOldRows({ tables: old.tables, source: 'legacy', deviceId }), time: oldBuild.erasedAt() });

  await db.transaction('rw', tablesOf(db), async () => {
    const known = await db.kv.get('legacyFingerprint');
    // Another tab has done it in the meantime.
    if (known?.value === fingerprint) return;
    if (await takesOver({ db, account: oldBuild.account() })) {
      await copyValues(db, old);
      await addOldRows({ db, now, rows, from: 'old-database' });
      await fillLanguages({ db, fold, now });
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

export interface AddOldRows {
  db: KenningDb;
  now: () => number;
  rows: OldRows;
  from: RowSource;
}

export async function addOldRows({ db, now, rows, from }: AddOldRows): Promise<void> {
  for (const [collection, incoming] of rows.rows) await mergeRows({ db, now, collection, rows: incoming, from });
  const mine: (StampRef | undefined)[] = await db.tallies().bulkGet(rows.tallies.map((tally) => tally.id));
  await db.tallies().bulkPut(rows.tallies.filter((tally, index) => isNewer(tally, mine[index] ?? NO_STAMP)));
  await db.quarantine.bulkPut(rows.unreadable);
}

/**
 * False when the old database belongs to another account than this store. That happens after somebody else
 * signed in on an old tab. Those rows must not be sent to the account of this store.
 */
async function takesOver({ db, account }: { db: KenningDb; account: ReturnType<OldBuild['account']> }): Promise<boolean> {
  if (account === null) return true;
  const owner = await readOwner(db);
  if (owner !== null) return owner === account.userId;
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

/** Without the rows that Erase removed. */
function since({ rows, time }: { rows: OldRows; time: number }): OldRows {
  const kept = [...rows.rows].map(([collection, list]) => [collection, list.filter((row) => row.updatedAt >= time)] as const);
  return {
    rows: new Map(kept),
    tallies: rows.tallies.filter((tally) => tally.updatedAt >= time),
    // Nobody can say how old a row is that nobody can read, and erased text must not come back.
    unreadable: time > 0 ? [] : rows.unreadable,
  };
}
