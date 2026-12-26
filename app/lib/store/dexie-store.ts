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
import { dexieRows } from './collections';
import { KenningDb, type QuarantinedRow } from './db';
import { dexieDevice } from './device';
import { parseKv } from './kv-values';
import { migrateOldDatabase, type OldBuild } from './migrate-legacy';
import type { Kv, Live, OpenStore, Store } from './ports';
import { dexieReplica, type Replica } from './replica';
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
  replicaOf: (userId: number) => Replica;
}

/**
 * Nothing touches IndexedDB before the first call, so a module may create the store while the server
 * renders. A call on the server rejects, because there is no IndexedDB.
 */
export function createDeviceStore({ fold, alsoErase = async () => [], oldBuild, now = Date.now, name, onClosed }: StoreDeps): DeviceStore {
  const beforeUse = async (opened: KenningDb): Promise<void> => {
    if (oldBuild === undefined) return;
    try {
      await migrateOldDatabase({ db: opened, fold, now, oldBuild });
    } catch (cause) {
      // The old database is as it was and no fingerprint is saved, so the next start tries again. Until
      // then the reader must still get at the rows that are here.
      reportError(cause, { scope: 'store-migration' });
    }
  };
  const db = new KenningDb({ name, onClosed, beforeUse });
  return {
    store: {
      rows: dexieRows({ db, now }),
      reviews: dexieReviews({ db, fold }),
      cards: dexieCards(db),
      kv: dexieKv(db),
      device: dexieDevice({ db, alsoErase }),
      live: dexieLive,
    },
    tallies: dexieTallies({ db, fold, now }),
    unreadable: async () => db.quarantine.toArray(),
    replicaOf: (userId) => dexieReplica({ db, fold, now, userId }),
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
