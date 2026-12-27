/** What the old app kept for each reader. Deleting an account deletes all of it: `account-deletion.test.ts` fails for a table that it does not know. */
import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  serial,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

import type { JsonValue } from '#app/lib/json';
import { users } from '../users';
import { languages, translations } from './dictionary';
import { enrichments, explanations, translationRuns } from './runs';

/** The name that stood beside public questions. The new app asks for one with each shared course. */
export const userProfiles = pgTable(
  'user_profiles',
  {
    userId: integer('user_id')
      .primaryKey()
      .references(() => users.id, { onDelete: 'cascade' }),
    publicName: text('public_name'),
    publicNameFolded: text('public_name_folded'),
    hideNewExplanationsByDefault: boolean('hide_new_explanations_by_default').default(false).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('user_profiles_public_name_folded_idx').on(table.publicNameFolded)],
);

/** Read by the carry-over. */
export const searchHistory = pgTable(
  'search_history',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    query: text('query').notNull(),
    fromLanguage: text('from_language').notNull(),
    toLanguage: text('to_language').notNull(),
    headwordId: text('headword_id'),
    translation: text('translation'),
    at: timestamp('at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('search_history_identity_idx').on(table.userId, table.query, table.fromLanguage, table.toLanguage),
    index('search_history_user_at_idx').on(table.userId, table.at.desc()),
  ],
);

/** Read by the carry-over. */
export const explanationAsks = pgTable(
  'explanation_asks',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    question: text('question').notNull(),
    questionNormalized: text('question_normalized').notNull(),
    fromLanguage: text('from_language').notNull(),
    toLanguage: text('to_language').notNull(),
    askedAt: timestamp('asked_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('explanation_asks_identity_idx').on(
      table.userId,
      table.fromLanguage,
      table.toLanguage,
      table.questionNormalized,
    ),
    index('explanation_asks_user_asked_idx').on(table.userId, table.askedAt.desc()),
  ],
);

/** Read by the carry-over, and closed at the start of the server. */
export const rooms = pgTable(
  'rooms',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    topic: text('topic').notNull(),
    topicNormalized: text('topic_normalized').notNull(),
    termLanguageCode: text('term_language_code')
      .notNull()
      .references(() => languages.code),
    glossLanguageCode: text('gloss_language_code')
      .notNull()
      .references(() => languages.code),
    status: text('status').notNull().default('pending'),
    stage: text('stage'),
    attempt: integer('attempt').notNull().default(1),
    buildDay: date('build_day').notNull(),
    content: jsonb('content').$type<JsonValue>(),
    checkedCount: integer('checked_count'),
    removedCount: integer('removed_count'),
    provider: text('provider').notNull(),
    model: text('model').notNull(),
    promptVersion: integer('prompt_version').notNull(),
    costUsd: numeric('cost_usd', { precision: 10, scale: 6 }),
    error: text('error'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
    finishedAt: timestamp('finished_at', { withTimezone: true }),
  },
  (table) => [
    check('rooms_status_check', sql`status in ('pending', 'ok', 'failed', 'budget')`),
    check('rooms_stage_check', sql`stage is null or stage in ('writing', 'checking')`),
    check('rooms_languages_differ_check', sql`term_language_code <> gloss_language_code`),
    uniqueIndex('rooms_identity_idx').on(
      table.userId,
      table.topicNormalized,
      table.termLanguageCode,
      table.glossLanguageCode,
    ),
    index('rooms_user_created_idx').on(table.userId, table.createdAt.desc()),
  ],
);

export const roomBuildDays = pgTable(
  'room_build_days',
  {
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    day: date('day').notNull(),
    builds: integer('builds').notNull().default(0),
  },
  (table) => [primaryKey({ columns: [table.userId, table.day] })],
);

export const enrichmentVotes = pgTable(
  'enrichment_votes',
  {
    enrichmentId: uuid('enrichment_id')
      .notNull()
      .references(() => enrichments.id, { onDelete: 'cascade' }),
    accountId: integer('account_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    value: smallint('value').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.enrichmentId, table.accountId] }),
    check('enrichment_votes_value_check', sql`value in (-1, 1)`),
    index('enrichment_votes_account_idx').on(table.accountId),
  ],
);

export const translationVotes = pgTable(
  'translation_votes',
  {
    translationId: uuid('translation_id')
      .notNull()
      .references(() => translations.id, { onDelete: 'cascade' }),
    accountId: integer('account_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    value: smallint('value').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.translationId, table.accountId] }),
    check('translation_votes_value_check', sql`value in (-1, 1)`),
    index('translation_votes_account_idx').on(table.accountId),
  ],
);

export const explanationVotes = pgTable(
  'explanation_votes',
  {
    explanationId: uuid('explanation_id')
      .notNull()
      .references(() => explanations.id, { onDelete: 'cascade' }),
    accountId: integer('account_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    value: smallint('value').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.explanationId, table.accountId] }),
    check('explanation_votes_value_check', sql`value in (-1, 1)`),
    index('explanation_votes_account_idx').on(table.accountId),
  ],
);

export const explanationAuthorship = pgTable(
  'explanation_authorship',
  {
    explanationId: uuid('explanation_id')
      .primaryKey()
      .references(() => explanations.id, { onDelete: 'cascade' }),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    listed: boolean('listed').default(true).notNull(),
    showName: boolean('show_name').default(false).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('explanation_authorship_user_idx').on(table.userId)],
);

export const explanationReports = pgTable(
  'explanation_reports',
  {
    id: serial('id').primaryKey(),
    explanationId: uuid('explanation_id')
      .notNull()
      .references(() => explanations.id, { onDelete: 'cascade' }),
    accountId: integer('account_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    reason: text('reason'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex('explanation_reports_reader_idx').on(table.explanationId, table.accountId)],
);

/** What the owner hid. The question stays when that account goes, the name does not. */
export const explanationModeration = pgTable(
  'explanation_moderation',
  {
    fromLanguageCode: text('from_language_code').notNull(),
    toLanguageCode: text('to_language_code').notNull(),
    questionNormalized: text('question_normalized').notNull(),
    hiddenAt: timestamp('hidden_at', { withTimezone: true }).defaultNow().notNull(),
    hiddenByUserId: integer('hidden_by_user_id').references(() => users.id, { onDelete: 'set null' }),
    reason: text('reason'),
  },
  (table) => [
    primaryKey({ columns: [table.fromLanguageCode, table.toLanguageCode, table.questionNormalized] }),
  ],
);

/** Who said that a translation is wrong. */
export const translationRejections = pgTable(
  'translation_rejections',
  {
    runId: uuid('run_id')
      .notNull()
      .references(() => translationRuns.id, { onDelete: 'cascade' }),
    accountId: integer('account_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.runId, table.accountId] }),
    index('translation_rejections_account_idx').on(table.accountId),
  ],
);

/** What was wrong with it. It names nobody, on purpose. */
export const translationRejectionSignals = pgTable(
  'translation_rejection_signals',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    runId: uuid('run_id')
      .notNull()
      .references(() => translationRuns.id, { onDelete: 'cascade' }),
    reason: text('reason').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    check('translation_rejection_signals_reason_check', sql`reason in ('missing', 'wrong', 'register', 'other')`),
    index('translation_rejection_signals_run_idx').on(table.runId),
  ],
);
