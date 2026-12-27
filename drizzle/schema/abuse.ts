import { integer, pgTable, primaryKey, text, timestamp } from 'drizzle-orm/pg-core';

/**
 * How often something happened, for the limits on mails and forms.
 *
 * NO ROW NAMES ANYBODY. `key` is a peppered hash behind its scope, or a fixed name for a count of the whole
 * installation, see `app/lib/abuse/counter-key.server.ts`. No address, no network and no account id belongs in
 * a column here, because a counter that leads back to a person is a record of that person.
 *
 * FIXED WINDOWS. The caller computes `windowStart`, never `now()`, so a counter is one row that can be named
 * without reading the table. The daily cleaning deletes the old ones.
 */
export const abuseCounters = pgTable(
  'abuse_counters',
  {
    key: text('key').notNull(),
    windowStart: timestamp('window_start', { withTimezone: true }).notNull(),
    count: integer('count').default(0).notNull(),
  },
  (table) => [primaryKey({ columns: [table.key, table.windowStart] })],
);
