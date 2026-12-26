/**
 * The store of the app, on IndexedDB.
 *
 * Only the composition root imports this file, once, where the tutor's fold is at hand:
 *
 *   const store = createStore({ fold: foldCard, alsoErase: [...], onClosed: showReloadNotice });
 *   <StoreProvider value={store}>
 *
 * Every other module gets the store through `useStore` (see use-live.ts) and knows only the ports.
 */
import { liveQuery } from 'dexie';

import { reportError } from '#app/lib/report-error';
import type { FoldCard } from '#app/lib/tutor/types';
import { dexieRows } from './collections';
import { KenningDb, type KenningDbOptions } from './db';
import { dexieDevice } from './device';
import { parseKv } from './kv-values';
import type { Kv, Live, OpenStore, Store } from './ports';
import { dexieCards, dexieReviews } from './review-log';

export interface StoreDeps extends KenningDbOptions {
  /** The scheduler. The store calls it inside its own transaction and never imports it. */
  fold: FoldCard;
  /**
   * More databases that Erase deletes. The composition root names the imported dictionary here, because no
   * file of this folder may name it (tests/unit/device-dictionary-never-reaches-server.test.ts).
   */
  alsoErase?: readonly string[];
  now?: () => number;
}

/**
 * Nothing touches IndexedDB before the first call, so a module may create the store while the server
 * renders. A call on the server rejects, because there is no IndexedDB.
 */
export function createStore({ fold, alsoErase = [], now = Date.now, name, onClosed }: StoreDeps): Store {
  const db = new KenningDb({ name, onClosed });
  return {
    rows: dexieRows({ db, now }),
    reviews: dexieReviews({ db, fold }),
    cards: dexieCards(db),
    kv: dexieKv(db),
    device: dexieDevice({ db, alsoErase }),
    live: dexieLive,
  };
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
