import type { NodePgDatabase } from 'drizzle-orm/node-postgres';

import type * as schema from './schema';

/**
 * The database as a parameter. A model takes it instead of importing `db.ts`, so
 * that its caller decides whether the work is part of a transaction.
 */
export type Database = NodePgDatabase<typeof schema>;
