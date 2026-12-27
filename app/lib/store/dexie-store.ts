/**
 * The store of the app, on IndexedDB.
 *
 * Only app-device.ts builds one for the app, once per page, where the tutor's fold is at hand. `_app.tsx`
 * hands `appStore` (app-store.ts) to `StoreProvider`. A second one would skip the migration of the first.
 *
 * Every other module gets the store through `useStore` (see use-live.ts) and knows only the ports.
 */
import { liveQuery } from 'dexie';

import { reportError } from '#app/lib/report-error';
import type { FoldCard } from '#app/lib/tutor/types';
import { inside } from './account-databases';
import { rowsOfBackup, type ParsedBackup } from './backup';
import { unconfirmedClock, type Clock } from './clock';
import { dexieRows } from './collections';
import { KenningDb, type QuarantinedRow } from './db';
import { dexieDevice } from './device';
import { parseKv } from './kv-values';
import { removeArrived, takeIn } from './left-over';
import { migrateOldDatabase, type OldBuild } from './migrate-legacy';
import { createOldWords, type OldWords } from './old-words';
import { forgetOldAiValues } from './old-ai-values';
import type { Kv, Live, OpenStore, Store } from './ports';
import { readAgain } from './quarantine';
import { dexieReplica, type Replica } from './replica';
import { importRows, type ImportResult } from './restore';
import { dexieCards, dexieReviews } from './review-log';
import { dexieTallies, type Tallies } from './tallies';

export interface StoreDeps {
  /** The scheduler. The store calls it inside its own transaction and never imports it. */
  fold: FoldCard;
  /**
   * More databases that Erase deletes. No file of this folder may name the imported dictionary
   * (tests/unit/device-dictionary-never-reaches-server.test.ts), so the composition root finds it.
   */
  alsoErase?: () => Promise<readonly string[]>;
  /** With it, the rows of the old build are copied at every start, before any call gets an answer. */
  oldBuild?: OldBuild;
  /** The app passes the one that the server corrects. Without it, `now` counts as not confirmed. */
  clock?: Clock;
  now?: () => number;
  name?: string;
  /** This tab let go of the database, for a newer build or an Erase in another tab. The page has to load again. */
  onClosed?: () => void;
}

/** The store, and what only the sync client, the export and the old screens may touch. */
export interface DeviceStore {
  store: Store;
  tallies: Tallies;
  /** Rows that this build cannot read. No screen shows them, but the export file holds them. */
  unreadable: () => Promise<QuarantinedRow[]>;
  /** Brings an export file in, as a whole or not at all. */
  importBackup: (backup: ParsedBackup) => Promise<ImportResult>;
  /**
   * Moves the words of a database that is left over into this one: first the copy, as a whole or not at all, then
   * the deletion of what has arrived. When the second one fails they are in both, and doing it again changes
   * nothing. `noPlace`: how many lookups found the history full, and stayed. Throws when this one is not of `userId`.
   */
  takeIn: (input: { name: string; userId: number }) => Promise<{ noPlace: number }>;
  /** Whether the words of the old build came over. */
  oldWords: OldWords;
  replicaOf: (userId: number) => Replica;
}

/**
 * Nothing touches IndexedDB before the first call, so a module may create the store while the server
 * renders. A call on the server rejects, because there is no IndexedDB.
 */
export function createDeviceStore(deps: StoreDeps): DeviceStore {
  const { fold, alsoErase = async () => [], oldBuild, now = Date.now, clock = unconfirmedClock(now), name, onClosed } = deps;
  const oldWords = createOldWords({
    copy: async (opened) => {
      if (oldBuild !== undefined) await migrateOldDatabase({ db: opened, clock, fold, oldBuild });
    },
    db: () => db,
  });
  const beforeUse = async (opened: KenningDb): Promise<void> => {
    // When it fails, the old database is as it was, and the next start tries again. Until then the reader
    // must still get at the rows that are here. The shell says that the old ones are missing.
    await oldWords.copyInto(opened);
    try {
      await readAgain({ db: opened, clock, fold });
    } catch (cause) {
      reportError(cause, { scope: 'store-quarantine' });
    }
    try {
      await forgetOldAiValues(opened);
    } catch (cause) {
      // The words must open all the same, and the next start tries again.
      reportError(cause, { scope: 'store-old-ai-values' });
    }
  };
  const db = new KenningDb({ name, onClosed, beforeUse });
  return {
    store: {
      rows: dexieRows({ db, clock }),
      reviews: dexieReviews({ db, clock, fold }),
      cards: dexieCards(db),
      kv: dexieKv(db),
      device: dexieDevice({ db, alsoErase }),
      live: dexieLive,
    },
    tallies: dexieTallies({ db, clock }),
    unreadable: async () => db.quarantine.toArray(),
    importBackup: async (backup) => {
      const record = await db.kv.get('deviceId');
      const deviceId = parseKv('deviceId', record?.value);
      if (deviceId === undefined) throw new Error('The store has no device id.');
      return importRows({ db, clock, fold, file: await rowsOfBackup({ backup, clock, deviceId }) });
    },
    takeIn: ({ name: leftOver, userId }) =>
      inside(leftOver, async (from) => {
        const arrived = await takeIn({ db, clock, fold, userId, from });
        await removeArrived({ from, clock, fold, userId, arrived });
        return { noPlace: arrived.noPlace.size };
      }),
    oldWords: oldWords.forReader,
    replicaOf: (userId) => dexieReplica({ db, clock, fold, userId }),
  };
}

export function createStore(deps: StoreDeps): Store {
  return createDeviceStore(deps).store;
}

/** `createStore`, but it resolves only when the database is open, and rejects when the browser refuses one. */
export const openStore = (async (deps: StoreDeps) => {
  const store = createStore(deps);
  await store.kv.get('deviceId');
  return store;
}) satisfies OpenStore;

function dexieKv(db: KenningDb): Kv {
  return {
    get: async (key) => {
      const record = await db.kv.get(key);
      return parseKv(key, record?.value);
    },
    set: async (key, value) => {
      await db.kv.put({ key, value });
    },
  };
}

/** Dexie tells every tab which rows changed through a BroadcastChannel and runs only the queries that read them. */
const dexieLive: Live = {
  watch: (query, onValue, onError = reportError) => {
    const subscription = liveQuery(query).subscribe(onValue, onError);
    return () => subscription.unsubscribe();
  },
};
