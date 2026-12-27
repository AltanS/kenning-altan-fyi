/** What a language model wrote for the old app, what it cost, and the queue that asked it. No row names a reader. */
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
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

import type { JsonValue } from '#app/lib/json';
import { headwords, languages, senses, sources } from './dictionary';

export const enrichments = pgTable(
  'enrichments',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    senseId: uuid('sense_id')
      .notNull()
      .references(() => senses.id),
    headwordId: uuid('headword_id')
      .notNull()
      .references(() => headwords.id),
    fromLanguageCode: text('from_language_code')
      .notNull()
      .references(() => languages.code),
    toLanguageCode: text('to_language_code')
      .notNull()
      .references(() => languages.code),
    provider: text('provider').notNull(),
    model: text('model').notNull(),
    promptVersion: integer('prompt_version').notNull(),
    status: text('status').notNull(),
    output: jsonb('output').$type<JsonValue>(),
    error: text('error'),
    costUsd: numeric('cost_usd', { precision: 10, scale: 6 }),
    latencyMs: integer('latency_ms').notNull(),
    flaggedForReview: boolean('flagged_for_review').default(false).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    check('enrichments_status_check', sql`status in ('ok', 'failed')`),
    uniqueIndex('enrichments_ok_cache_key_unique')
      .on(
        table.senseId,
        table.fromLanguageCode,
        table.toLanguageCode,
        table.model,
        table.promptVersion,
      )
      .where(sql`"status" = 'ok'`),
    index('enrichments_lookup_idx').on(
      table.headwordId,
      table.fromLanguageCode,
      table.toLanguageCode,
      table.model,
      table.promptVersion,
    ),
  ],
);

/** Closed at the start of the server, see `old-jobs.server.ts`. */
export const translationRuns = pgTable(
  'translation_runs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    headwordId: uuid('headword_id')
      .notNull()
      .references(() => headwords.id),
    fromLanguageCode: text('from_language_code')
      .notNull()
      .references(() => languages.code),
    toLanguageCode: text('to_language_code')
      .notNull()
      .references(() => languages.code),
    promptVersion: integer('prompt_version').notNull(),
    provider: text('provider').notNull(),
    model: text('model').notNull(),
    status: text('status').notNull().default('pending'),
    output: jsonb('output').$type<JsonValue>(),
    written: jsonb('written').$type<JsonValue>(),
    capped: boolean('capped').default(false).notNull(),
    error: text('error'),
    costUsd: numeric('cost_usd', { precision: 10, scale: 6 }),
    latencyMs: integer('latency_ms'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    finishedAt: timestamp('finished_at', { withTimezone: true }),
    retractedAt: timestamp('retracted_at', { withTimezone: true }),
  },
  (table) => [
    check('translation_runs_status_check', sql`status in ('pending', 'ok', 'failed', 'budget')`),
    index('translation_runs_latest_idx').on(
      table.headwordId,
      table.fromLanguageCode,
      table.toLanguageCode,
      table.createdAt.desc(),
    ),
  ],
);

/** Holds sentences that readers typed. Closed at the start of the server. */
export const phraseTranslations = pgTable(
  'phrase_translations',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    fromLanguageCode: text('from_language_code')
      .notNull()
      .references(() => languages.code),
    toLanguageCode: text('to_language_code')
      .notNull()
      .references(() => languages.code),
    sourceText: text('source_text').notNull(),
    sourceNormalized: text('source_normalized').notNull(),
    status: text('status').notNull().default('pending'),
    translationText: text('translation_text'),
    provider: text('provider').notNull(),
    model: text('model').notNull(),
    promptVersion: integer('prompt_version').notNull(),
    costUsd: numeric('cost_usd', { precision: 10, scale: 6 }),
    latencyMs: integer('latency_ms'),
    error: text('error'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    finishedAt: timestamp('finished_at', { withTimezone: true }),
  },
  (table) => [
    check('phrase_translations_status_check', sql`status in ('pending', 'ok', 'failed', 'budget')`),
    index('phrase_translations_latest_idx').on(
      table.fromLanguageCode,
      table.toLanguageCode,
      table.sourceNormalized,
      table.createdAt.desc(),
    ),
  ],
);

/** Holds questions that readers typed. Read by the carry-over, and closed at the start of the server. */
export const explanations = pgTable(
  'explanations',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    fromLanguageCode: text('from_language_code')
      .notNull()
      .references(() => languages.code),
    toLanguageCode: text('to_language_code')
      .notNull()
      .references(() => languages.code),
    question: text('question').notNull(),
    questionNormalized: text('question_normalized').notNull(),
    status: text('status').notNull().default('pending'),
    answer: jsonb('answer').$type<JsonValue>(),
    provider: text('provider').notNull(),
    model: text('model').notNull(),
    promptVersion: integer('prompt_version').notNull(),
    costUsd: numeric('cost_usd', { precision: 10, scale: 6 }),
    latencyMs: integer('latency_ms'),
    error: text('error'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    finishedAt: timestamp('finished_at', { withTimezone: true }),
  },
  (table) => [
    check('explanations_status_check', sql`status in ('pending', 'ok', 'failed', 'budget')`),
    index('explanations_latest_idx').on(
      table.fromLanguageCode,
      table.toLanguageCode,
      table.questionNormalized,
      table.createdAt.desc(),
    ),
    index('explanations_public_listing_idx')
      .on(table.fromLanguageCode, table.createdAt.desc())
      .where(sql`"status" = 'ok'`),
  ],
);

export const quizScaffoldCards = pgTable(
  'quiz_scaffold_cards',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    fromLanguageCode: text('from_language_code').notNull(),
    toLanguageCode: text('to_language_code').notNull(),
    lemma: text('lemma').notNull(),
    lemmaNormalized: text('lemma_normalized').notNull(),
    translation: text('translation').notNull(),
    pos: text('pos'),
    note: text('note'),
    sourceId: uuid('source_id')
      .notNull()
      .references(() => sources.id),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('quiz_scaffold_cards_pair_lemma_idx').on(table.fromLanguageCode, table.toLanguageCode, table.lemmaNormalized),
    index('quiz_scaffold_cards_pair_idx').on(table.fromLanguageCode, table.toLanguageCode),
  ],
);

/** Closed at the start of the server. */
export const quizScaffoldRuns = pgTable(
  'quiz_scaffold_runs',
  {
    fromLanguageCode: text('from_language_code').notNull(),
    toLanguageCode: text('to_language_code').notNull(),
    status: text('status').notNull().default('pending'),
    requestedCount: integer('requested_count').notNull(),
    written: integer('written'),
    error: text('error'),
    costUsd: numeric('cost_usd', { precision: 10, scale: 6 }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    finishedAt: timestamp('finished_at', { withTimezone: true }),
  },
  (table) => [
    primaryKey({ columns: [table.fromLanguageCode, table.toLanguageCode] }),
    check('quiz_scaffold_runs_status_check', sql`${table.status} IN ('pending', 'ok', 'failed', 'budget')`),
  ],
);

export const reenrichmentLog = pgTable(
  'reenrichment_log',
  {
    headwordId: uuid('headword_id')
      .notNull()
      .references(() => headwords.id),
    fromLanguageCode: text('from_language_code')
      .notNull()
      .references(() => languages.code),
    toLanguageCode: text('to_language_code')
      .notNull()
      .references(() => languages.code),
    lastQueuedAt: timestamp('last_queued_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [primaryKey({ columns: [table.headwordId, table.fromLanguageCode, table.toLanguageCode] })],
);

export const retranslationLog = pgTable(
  'retranslation_log',
  {
    headwordId: uuid('headword_id')
      .notNull()
      .references(() => headwords.id),
    fromLanguageCode: text('from_language_code')
      .notNull()
      .references(() => languages.code),
    toLanguageCode: text('to_language_code')
      .notNull()
      .references(() => languages.code),
    lastQueuedAt: timestamp('last_queued_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [primaryKey({ columns: [table.headwordId, table.fromLanguageCode, table.toLanguageCode] })],
);

export const dailyBudget = pgTable('daily_budget', {
  day: date('day').primaryKey(),
  reservedUsd: numeric('reserved_usd', { precision: 12, scale: 6 }).default('0').notNull(),
  spentUsd: numeric('spent_usd', { precision: 12, scale: 6 }).default('0').notNull(),
});

export const abuseRejections = pgTable(
  'abuse_rejections',
  {
    day: date('day').notNull(),
    reason: text('reason').notNull(),
    count: integer('count').default(0).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.day, table.reason] }),
    check('abuse_rejections_reason_check', sql`reason in ('rate-limited', 'budget')`),
  ],
);

export const alertLog = pgTable(
  'alert_log',
  {
    day: date('day').notNull(),
    kind: text('kind').notNull(),
    raisedAt: timestamp('raised_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.day, table.kind] }),
    check('alert_log_kind_check', sql`kind in ('budget-warning', 'budget-cap')`),
  ],
);

/** `updatedBy` named the owner who changed it. Deleting that account empties it. */
export const appSettings = pgTable('app_settings', {
  key: text('key').primaryKey(),
  value: jsonb('value').$type<JsonValue>().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  updatedBy: text('updated_by'),
});

/** Names the owner who changed a setting. Deleting that account empties both columns. */
export const appSettingsAudit = pgTable(
  'app_settings_audit',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    key: text('key').notNull(),
    before: jsonb('before').$type<JsonValue>(),
    after: jsonb('after').$type<JsonValue>().notNull(),
    actorUserId: text('actor_user_id'),
    actorEmail: text('actor_email'),
    at: timestamp('at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('app_settings_audit_key_at_idx').on(table.key, table.at.desc()),
  ],
);

/** The context of a job can hold a sentence or a question, and never says whose. */
export const workflows = pgTable(
  'workflows',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    type: text('type').notNull(),
    status: text('status').notNull().default('pending'),
    context: jsonb('context').notNull().default({}),
    currentStage: text('current_stage'),
    checkpointStatus: text('checkpoint_status'),
    errorMessage: text('error_message'),
    templateVersion: text('template_version').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    startedAt: timestamp('started_at', { withTimezone: true }),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    jobId: text('job_id'),
  },
  (table) => [
    index('workflows_status_idx').on(table.status),
    index('workflows_type_idx').on(table.type),
    index('workflows_created_at_idx').on(table.createdAt),
    index('workflows_type_status_idx').on(table.type, table.status),
  ],
);

export const workflowOperations = pgTable(
  'workflow_operations',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    workflowId: uuid('workflow_id')
      .notNull()
      .references(() => workflows.id, { onDelete: 'cascade' }),
    type: text('type').notNull(),
    stage: text('stage').notNull(),
    status: text('status').notNull().default('pending'),
    result: jsonb('result'),
    errorMessage: text('error_message'),
    attempts: integer('attempts').notNull().default(0),
    maxAttempts: integer('max_attempts').notNull().default(3),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    startedAt: timestamp('started_at', { withTimezone: true }),
    completedAt: timestamp('completed_at', { withTimezone: true }),
  },
  (table) => [
    index('workflow_operations_workflow_id_idx').on(table.workflowId),
    index('workflow_operations_status_idx').on(table.status),
    index('workflow_operations_workflow_stage_idx').on(table.workflowId, table.stage),
  ],
);

export const workflowLocks = pgTable(
  'workflow_locks',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    entityType: text('entity_type').notNull(),
    entityId: text('entity_id').notNull(),
    workflowId: uuid('workflow_id')
      .notNull()
      .references(() => workflows.id, { onDelete: 'cascade' }),
    acquiredAt: timestamp('acquired_at', { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
  },
  (table) => [
    unique('workflow_locks_entity_unique').on(table.entityType, table.entityId),
    index('workflow_locks_workflow_id_idx').on(table.workflowId),
    index('workflow_locks_expires_at_idx').on(table.expiresAt),
  ],
);
