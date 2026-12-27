/** The shared dictionary of the old app: imported words, their meanings and what joined them. Nothing here is about a reader. */
import { sql } from 'drizzle-orm';
import {
  check,
  index,
  integer,
  pgTable,
  primaryKey,
  real,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';

export const languages = pgTable('languages', {
  code: text('code').primaryKey(),
  name: text('name').notNull(),
});

export const sources = pgTable('sources', {
  id: uuid('id').primaryKey().defaultRandom(),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  url: text('url'),
  licence: text('licence').notNull(),
  attribution: text('attribution').notNull(),
  importedAt: timestamp('imported_at', { withTimezone: true }),
  version: text('version'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

/** Read by the carry-over: which language a saved word is in. */
export const headwords = pgTable(
  'headwords',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    languageCode: text('language_code')
      .notNull()
      .references(() => languages.code),
    lemma: text('lemma').notNull(),
    lemmaNormalized: text('lemma_normalized').notNull(),
    pos: text('pos'),
    sourceId: uuid('source_id')
      .notNull()
      .references(() => sources.id),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    unique('headwords_language_lemma_pos_unique')
      .on(table.languageCode, table.lemma, table.pos)
      .nullsNotDistinct(),
    index('headwords_language_code_idx').on(table.languageCode),
    index('headwords_language_lemma_normalized_idx').on(table.languageCode, table.lemmaNormalized),
    index('headwords_source_id_idx').on(table.sourceId),
  ],
);

export const senses = pgTable(
  'senses',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    headwordId: uuid('headword_id')
      .notNull()
      .references(() => headwords.id),
    sourceId: uuid('source_id')
      .notNull()
      .references(() => sources.id),
    externalId: text('external_id'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    unique('senses_source_external_id_unique').on(table.sourceId, table.externalId),
    index('senses_headword_id_idx').on(table.headwordId),
    index('senses_source_id_idx').on(table.sourceId),
  ],
);

export const senseVersions = pgTable(
  'sense_versions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    senseId: uuid('sense_id')
      .notNull()
      .references(() => senses.id),
    version: integer('version').notNull(),
    glossLanguageCode: text('gloss_language_code')
      .notNull()
      .references(() => languages.code),
    gloss: text('gloss').notNull(),
    notes: text('notes'),
    sourceId: uuid('source_id')
      .notNull()
      .references(() => sources.id),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    unique('sense_versions_sense_gloss_language_version_unique').on(
      table.senseId,
      table.glossLanguageCode,
      table.version,
    ),
    index('sense_versions_sense_id_idx').on(table.senseId),
    index('sense_versions_gloss_language_code_idx').on(table.glossLanguageCode),
    index('sense_versions_source_id_idx').on(table.sourceId),
  ],
);

export const translations = pgTable(
  'translations',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    fromSenseId: uuid('from_sense_id')
      .notNull()
      .references(() => senses.id),
    toSenseId: uuid('to_sense_id')
      .notNull()
      .references(() => senses.id),
    sourceId: uuid('source_id')
      .notNull()
      .references(() => sources.id),
    confidence: real('confidence'),
    note: text('note'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    unique('translations_from_to_source_unique').on(table.fromSenseId, table.toSenseId, table.sourceId),
    check('translations_distinct_senses_check', sql`${table.fromSenseId} <> ${table.toSenseId}`),
    index('translations_from_sense_id_idx').on(table.fromSenseId),
    index('translations_to_sense_id_idx').on(table.toSenseId),
    index('translations_source_id_idx').on(table.sourceId),
  ],
);

export const headwordLinks = pgTable(
  'headword_links',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    fromHeadwordId: uuid('from_headword_id')
      .notNull()
      .references(() => headwords.id),
    toHeadwordId: uuid('to_headword_id')
      .notNull()
      .references(() => headwords.id),
    sourceId: uuid('source_id')
      .notNull()
      .references(() => sources.id),
    kind: text('kind').notNull().default('panlex-fallback'),
    score: real('score'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    unique('headword_links_from_to_source_unique').on(table.fromHeadwordId, table.toHeadwordId, table.sourceId),
    index('headword_links_from_headword_id_idx').on(table.fromHeadwordId),
    index('headword_links_to_headword_id_idx').on(table.toHeadwordId),
    index('headword_links_source_id_idx').on(table.sourceId),
  ],
);

export const examples = pgTable(
  'examples',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    senseId: uuid('sense_id').references(() => senses.id),
    headwordId: uuid('headword_id').references(() => headwords.id),
    languageCode: text('language_code')
      .notNull()
      .references(() => languages.code),
    text: text('text').notNull(),
    translationText: text('translation_text'),
    translationLanguageCode: text('translation_language_code').references(() => languages.code),
    sourceId: uuid('source_id')
      .notNull()
      .references(() => sources.id),
    externalId: text('external_id'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    unique('examples_source_external_id_unique').on(table.sourceId, table.externalId),
    index('examples_sense_id_idx').on(table.senseId),
    index('examples_headword_id_idx').on(table.headwordId),
    index('examples_language_code_idx').on(table.languageCode),
    index('examples_translation_language_code_idx').on(table.translationLanguageCode),
    index('examples_source_id_idx').on(table.sourceId),
  ],
);

export const exampleHeadwords = pgTable(
  'example_headwords',
  {
    exampleId: uuid('example_id')
      .notNull()
      .references(() => examples.id),
    headwordId: uuid('headword_id')
      .notNull()
      .references(() => headwords.id),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.exampleId, table.headwordId], name: 'example_headwords_pkey' }),
    index('example_headwords_headword_id_idx').on(table.headwordId),
  ],
);

export const entryAliases = pgTable(
  'entry_aliases',
  {
    retiredId: uuid('retired_id').primaryKey(),
    replacementId: uuid('replacement_id').notNull(),
    entity: text('entity').notNull(),
    reason: text('reason'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    check(
      'entry_aliases_entity_check',
      sql`${table.entity} IN ('headword', 'sense', 'translation')`,
    ),
  ],
);
