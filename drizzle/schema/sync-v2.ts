/**
 * `sync_users` and `sync_rows`, the server half of sync version 2.
 *
 * ONE ROW PER ROW. The first sync kept a reader's whole data as one document in
 * `sync_blobs`. Here each list, word, note, lookup and review is a row of its
 * own, with the stamp the device gave it, so two devices that change two things
 * never compete for one version number. `sync_blobs` stays as it is for the old
 * app builds that still write it.
 *
 * `seq` IS WHAT A PULL ASKS WITH, AND IT MUST NEVER SKIP A ROW. A plain Postgres
 * sequence hands out numbers before the commit, so a reader can see number 2,
 * store it as its cursor, and never ask for number 1 that commits a moment
 * later. `sync_users.last_seq` is a counter per account instead. A push locks
 * that row, numbers its rows from it and writes it back in one transaction, so
 * the numbers of one account appear in commit order, always.
 *
 * `epoch` NAMES THIS COPY OF THE ACCOUNT. After a restored backup the counter
 * goes back and old cursors point into the future. A new epoch tells every
 * device to start again from zero and to send what it has.
 *
 * A TOMBSTONE HOLDS NO CONTENT, and the check constraint says so: deleted text
 * leaves the server too.
 *
 * `onDelete: 'cascade'` is the erasure mechanism, as on `sync_blobs`.
 */
import { sql, type InferInsertModel, type InferSelectModel } from 'drizzle-orm';
import {
  bigint,
  boolean,
  check,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

import type { JsonObject } from '#app/lib/json';
import type { SeenVersions, SyncCollection } from '#app/lib/sync/wire';

import { users } from './users';

export const syncUsers = pgTable('sync_users', {
  userId: integer('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  epoch: uuid('epoch').defaultRandom().notNull(),
  /** The last number given out. A push takes the lock on this row before it reads it. */
  lastSeq: bigint('last_seq', { mode: 'number' }).default(0).notNull(),
  /**
   * What this account holds, kept in step by every push, for the account limit.
   * Live rows and deleted ones are counted apart: with one number for both, a
   * reader at the limit could delete everything and still be at the limit.
   */
  rowCount: integer('row_count').default(0).notNull(),
  tombstoneCount: integer('tombstone_count').default(0).notNull(),
  /** The sum of `payload_bytes` of its rows. */
  payloadBytes: bigint('payload_bytes', { mode: 'number' }).default(0).notNull(),
  /** When the old tables were copied into `sync_rows`. NULL means not yet. The copy may safely run again. */
  carriedOverAt: timestamp('carried_over_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const syncRows = pgTable(
  'sync_rows',
  {
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    collection: text('collection').$type<SyncCollection>().notNull(),
    rowId: text('row_id').notNull(),
    seq: bigint('seq', { mode: 'number' }).notNull(),
    /** `(lamport, device_id)` decides which of two versions wins. The time below never does. */
    lamport: bigint('lamport', { mode: 'number' }).notNull(),
    deviceId: text('device_id').notNull(),
    /** Epoch ms on the device that wrote the row. For display only. */
    rowUpdatedAt: bigint('row_updated_at', { mode: 'number' }).notNull(),
    deleted: boolean('deleted').notNull(),
    payload: jsonb('payload').$type<JsonObject>(),
    /** Of the JSON text of `payload` and of `seen`, because both take room. */
    payloadBytes: integer('payload_bytes').notNull(),
    /** `s` of the wire format, also on a deleted row. NULL: the device that wrote the row did not say. */
    seen: jsonb('seen').$type<SeenVersions>(),
    receivedAt: timestamp('received_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    primaryKey({ name: 'sync_rows_pk', columns: [table.userId, table.collection, table.rowId] }),
    uniqueIndex('sync_rows_user_seq_idx').on(table.userId, table.seq),
    // The names of SYNC_COLLECTIONS in app/lib/sync/wire.ts, written out because
    // a migration is text. tests/integration/sync/push.test.ts writes one row of
    // each, so a name that is missing here fails there.
    check(
      'sync_rows_collection_check',
      sql`collection in ('lists', 'listItems', 'notes', 'favorites', 'history', 'documents', 'profile', 'items', 'reviews')`,
    ),
    check('sync_rows_tombstone_check', sql`deleted = (payload is null)`),
  ],
);

export type SelectSyncUser = InferSelectModel<typeof syncUsers>;
export type InsertSyncUser = InferInsertModel<typeof syncUsers>;
export type SelectSyncRow = InferSelectModel<typeof syncRows>;
export type InsertSyncRow = InferInsertModel<typeof syncRows>;
