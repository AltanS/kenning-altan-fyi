/** The Dexie database behind the store. Only this folder imports Dexie, every other module sees the ports. */
import { Dexie, type Table } from 'dexie';

import type { Card } from '#app/lib/tutor/types';
import type { KvRecord } from './kv-values';
import { STORE_NAME, STORE_TABLES_V1, type RowCollection, type Rows } from './ports';
import type { SavedEvent, SavedRow } from './saved-row';

export interface KenningDbOptions {
  /** Only a test passes a name. */
  name?: string;
  /** Another tab upgraded or erased the store. This tab has let go of it and cannot use it any more. */
  onClosed?: () => void;
}

export class KenningDb extends Dexie {
  declare reviews: Table<SavedEvent, string>;
  declare cards: Table<Card, string>;
  declare kv: Table<KvRecord, string>;

  constructor({ name = STORE_NAME, onClosed }: KenningDbOptions = {}) {
    super(name);
    this.version(1).stores(STORE_TABLES_V1);

    // In the transaction that creates the database, so two tabs that start together get one device id.
    this.on('populate', (tx) => tx.table<KvRecord>('kv').add({ key: 'deviceId', value: crypto.randomUUID() }));

    // Dexie's own listener runs after this one and turns automatic opening on again. A tab left open would
    // then create the database again right after Erase. Returning false stops that listener.
    this.on('versionchange', () => {
      this.close({ disableAutoOpen: true });
      onClosed?.();
      return false;
    });
  }

  rows<C extends RowCollection>(collection: C): Table<SavedRow<Rows[C]>, string> {
    return this.table(collection);
  }
}
