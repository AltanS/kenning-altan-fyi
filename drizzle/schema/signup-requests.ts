/**
 * Asked-for and invited accounts that do not exist yet.
 *
 * NO ROW IN `users` BEFORE THE LINK. A sign-up form that writes a user for every
 * address it is given is a table that a stranger fills, and it kept the first
 * password for an address that its owner had never confirmed. A row here holds an
 * address and the digest of one link. The account is made by whoever opens the
 * link and chooses a password there.
 *
 * ONLY THE DIGEST IS STORED, as in `user_tokens`, so a dump opens nothing.
 *
 * THE ADDRESS DOES NOT STAY. `forgetOldRequests` sets it to NULL a week after the
 * link has expired, and removes the row later.
 */
import type { InferInsertModel, InferSelectModel } from 'drizzle-orm';
import { pgTable, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core';

import type { LanguageCode } from '#app/i18n/language-prefs';

export const signupRequests = pgTable(
  'signup_requests',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    /** In the form of `normalizeEmail`. NULL once the row only serves as a record. */
    email: text('email'),
    /** SHA-256 hex of the token in the link. */
    tokenHash: text('token_hash').notNull(),
    /** The language the mail is written in. */
    language: text('language').$type<LanguageCode>().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    /** NULL for a link that `pnpm cli invite` printed, and for a mail that never went out. */
    mailedAt: timestamp('mailed_at', { withTimezone: true }),
    /** When the account was made. A link works once. */
    confirmedAt: timestamp('confirmed_at', { withTimezone: true }),
  },
  (table) => [unique('signup_requests_token_hash_unique').on(table.tokenHash)],
);

export type InsertSignupRequest = InferInsertModel<typeof signupRequests>;
export type SelectSignupRequest = InferSelectModel<typeof signupRequests>;
