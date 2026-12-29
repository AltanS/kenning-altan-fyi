/**
 * Every table of the database. `drizzle/db.ts` and `drizzle.config.ts` read this file and no other.
 */
import { type InferInsertModel, type InferSelectModel } from 'drizzle-orm';
import { pgTable, text, timestamp, index, boolean, uuid } from 'drizzle-orm/pg-core';

/** Accounts, and the links in the mails to them. */
export * from './schema/users';

/** Sign-ups that were asked for or handed out, before there is an account. */
export * from './schema/signup-requests';

/** The rows that a reader's devices share. */
export * from './schema/sync-v2';

/** The one document per account that an open tab of the old app still pushes. */
export * from './schema/sync';

/** Courses that learners shared, and what others reported about them. */
export * from './schema/shared-courses';

/** Anonymous counters for the limits on mails and forms. */
export * from './schema/abuse';

/** Hosted MCP tokens, OAuth 2.1 grants, and metadata-only tool audit logs. */
export * from './schema/mcp';

/** The tables of the old app, kept for the way back. */
export * from './schema/old-app';

/**
 * The bearer credentials for `/api/v1/*`.
 *
 * A key belongs to nobody. The operator mints it from the CLI, and the only question that is asked of it is
 * whether it may reach the superadmin endpoints.
 */
export const apiKeys = pgTable(
  'api_keys',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    name: text('name').notNull(),
    prefix: text('prefix').notNull(),
    hash: text('hash').notNull(),
    /** Whether it may reach `/api/v1/admin/db/*` and the list of keys. */
    isSuperadmin: boolean('is_superadmin').default(false).notNull(),
    lastUsedAt: timestamp('last_used_at'),
    expiresAt: timestamp('expires_at'),
    revoked: boolean('revoked').default(false).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('api_keys_prefix_idx').on(table.prefix)],
);

export type InsertApiKey = InferInsertModel<typeof apiKeys>;
export type SelectApiKey = InferSelectModel<typeof apiKeys>;

/** Which data migrations have run here. */
export const dataMigrations = pgTable('data_migrations', {
  name: text('name').primaryKey(),
  appliedAt: timestamp('applied_at').defaultNow().notNull(),
});

export type InsertDataMigration = InferInsertModel<typeof dataMigrations>;
export type SelectDataMigration = InferSelectModel<typeof dataMigrations>;
