/** The Dexie database behind the store. Only this folder imports Dexie, every other module sees the ports. */
import { Dexie, type Table } from 'dexie';

import type { Card } from '#app/lib/tutor/types';
import type { KvRecord } from './kv-values';
import { STORE_NAME, STORE_TABLES_V1, type RowCollection, type Rows } from './ports';
import type { AnyRow, SavedEvent, SavedRow } from './saved-row';

/** What a flashcard session of the old screens counted for one list item. It stays on this device. */
export interface Tally {
  /** The id of the list item. */
  id: string;
  gotItCount: number;
  stillLearningCount: number;
  lastReviewedAt: number;
}

/** Where a row came from that this build cannot read. The full `source` is one of these, a colon and the table. */
export const ASIDE = {
  server: 'server',
  /** Of the server of an account that is gone. Taken in with the other words that are left over. */
  leftOver: 'left-over',
  oldDatabase: 'legacy',
  oldDocument: 'old-document',
  file: 'backup',
  oldFile: 'old-backup',
} as const;

/** A row that this build cannot read, kept as it was. The export file contains it, and each start tries it again. */
export interface QuarantinedRow {
  source: string;
  id: string;
  text: string;
}

export interface KenningDbOptions {
  /** Each account has a database of its own (databases.ts). */
  name?: string;
  /** Another tab upgraded or erased the store. This tab has let go of it and cannot use it any more. */
  onClosed?: () => void;
  /**
   * Runs each time the database opens, before any other call gets through. The handle it gets is the only
   * one that works in the meantime. When it throws, the database does not open.
   */
  beforeUse?: (db: KenningDb) => Promise<void>;
}

export class KenningDb extends Dexie {
  declare reviews: Table<SavedEvent, string>;
  declare cards: Table<Card, string>;
  declare kv: Table<KvRecord, string>;
  declare quarantine: Table<QuarantinedRow, [string, string]>;

  constructor({ name = STORE_NAME, onClosed, beforeUse }: KenningDbOptions = {}) {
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

    this.on(
      'ready',
      async (opened) => {
        if (beforeUse === undefined) return;
        if (!(opened instanceof KenningDb)) throw new Error('Dexie opened another database than this one.');
        await beforeUse(opened);
      },
      true,
    );
  }

  rows<C extends RowCollection>(collection: C): Table<SavedRow<Rows[C]>, string> {
    return this.table(collection);
  }

  /** The same table, for code that moves rows and never looks into them. */
  synced(collection: RowCollection): Table<SavedRow<AnyRow>, string> {
    return this.table(collection);
  }

  tallies(): Table<SavedRow<Tally>, string> {
    return this.table('reviewState');
  }
}
