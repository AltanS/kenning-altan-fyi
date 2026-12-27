/**
 * `shared_courses` and `course_reports`: the courses that learners gave to the community, and what others said
 * about them.
 *
 * ONE ROW PER VERSION, because a new version waits while the old one stays public. The two partial indexes say
 * what may stand side by side: one public and one waiting version of a course, and never the same content twice.
 * `app/models/shared-courses.server.ts` checks all of it first and answers in words. The indexes are there for
 * the day when that code has a mistake.
 *
 * WHAT THE AUTHOR TOOK BACK LEAVES THE SERVER. The row stays, so that the author can see it and nobody else can
 * share the same content or take the id. The body does not, and the check constraint says so.
 *
 * `onDelete: 'cascade'` ON THE AUTHOR IS THE ERASURE. The reports go with the course. `decided_by` is `set null`:
 * when the account of an operator goes, what they decided stands.
 *
 * A REPORT NAMES NOBODY, unless a signed-in person asked for an answer. It has no column for an address.
 */
import { sql, type InferInsertModel, type InferSelectModel } from 'drizzle-orm';
import { boolean, check, foreignKey, index, integer, jsonb, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';

import type { ExplainLang, Lang } from '#app/lib/lang';
import type { OwnCourse } from '#app/lib/own-course/format';
import type { CourseState, ReportReason } from '#app/lib/shared-courses/contract';

import { users } from './users';

export const sharedCourses = pgTable(
  'shared_courses',
  {
    /** The id that the author's device made. It belongs to the account that shared it first. */
    courseId: text('course_id').notNull(),
    version: integer('version').notNull(),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    publicName: text('public_name'),
    lang: text('lang').$type<Lang>().notNull(),
    level: text('level').$type<OwnCourse['level']>().notNull(),
    explainIn: text('explain_in').$type<ExplainLang>().notNull(),
    title: text('title').notNull(),
    goal: text('goal').notNull(),
    body: jsonb('body').$type<OwnCourse>(),
    bytes: integer('bytes').notNull(),
    /** Learners read "Has rough words": the author says so, or the owner marked it. The body stays as it was sent. */
    rough: boolean('rough').default(false).notNull(),
    /** The id of the `COURSE_LICENCE` that the author ticked, and when. */
    licence: text('licence').notNull(),
    licenceAgreedAt: timestamp('licence_agreed_at', { withTimezone: true }).notNull(),
    /** Over what a learner sees. Not over the id, the version and who made it, or a copy would pass as new. */
    contentHash: text('content_hash').notNull(),
    state: text('state').$type<CourseState>().notNull(),
    /** Why it was refused or taken down. The author reads it. */
    reason: text('reason'),
    /** Its place in the queue of the owner. */
    sharedAt: timestamp('shared_at', { withTimezone: true }).defaultNow().notNull(),
    /** The last decision of the owner. For a public course, when it became public. */
    decidedAt: timestamp('decided_at', { withTimezone: true }),
    decidedBy: integer('decided_by').references(() => users.id, { onDelete: 'set null' }),
    /**
     * The name of a person who speaks the language well and has read this version. The owner writes it with the
     * decision. It is never taken from the body, where the author could write any name.
     */
    readBy: text('read_by'),
    /** The language in which the author read the app when they sent it. The mail with the decision is in it. */
    uiLang: text('ui_lang'),
    /** When a newer version took the place of one that was still waiting. The owner reads it; the place is kept. */
    changedAt: timestamp('changed_at', { withTimezone: true }),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    primaryKey({ name: 'shared_courses_pk', columns: [table.courseId, table.version] }),
    uniqueIndex('shared_courses_one_public_idx').on(table.courseId).where(sql`state = 'public'`),
    uniqueIndex('shared_courses_one_waiting_idx').on(table.courseId).where(sql`state = 'waiting'`),
    uniqueIndex('shared_courses_content_idx')
      .on(table.contentHash)
      .where(sql`state in ('waiting', 'public', 'refused', 'taken-down')`),
    index('shared_courses_user_idx').on(table.userId),
    index('shared_courses_state_idx').on(table.state, table.decidedAt),
    // The names of COURSE_STATES, written out because a migration is text.
    check('shared_courses_state_check', sql`state in ('waiting', 'public', 'refused', 'withdrawn', 'taken-down', 'replaced')`),
    check('shared_courses_body_check', sql`(state = 'withdrawn') = (body is null)`),
    check('shared_courses_read_by_check', sql`read_by is null or decided_at is not null`),
  ],
);

export const courseReports = pgTable(
  'course_reports',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    courseId: text('course_id').notNull(),
    version: integer('version').notNull(),
    /** NULL: the report is about the whole course. */
    exerciseId: text('exercise_id'),
    reason: text('reason').$type<ReportReason>().notNull(),
    text: text('text'),
    state: text('state').$type<'open' | 'done'>().default('open').notNull(),
    /** Set only when a signed-in person wants an answer. */
    reporterUserId: integer('reporter_user_id').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    doneAt: timestamp('done_at', { withTimezone: true }),
  },
  (table) => [
    foreignKey({
      name: 'course_reports_course_fk',
      columns: [table.courseId, table.version],
      foreignColumns: [sharedCourses.courseId, sharedCourses.version],
    }).onDelete('cascade'),
    index('course_reports_course_idx').on(table.courseId, table.version),
    index('course_reports_open_idx').on(table.createdAt).where(sql`state = 'open'`),
    check('course_reports_reason_check', sql`reason in ('language', 'insult', 'copied', 'other')`),
    check('course_reports_state_check', sql`(state = 'open' and done_at is null) or (state = 'done' and done_at is not null)`),
    check('course_reports_text_check', sql`char_length(text) <= 500`),
  ],
);

export type SelectSharedCourse = InferSelectModel<typeof sharedCourses>;
export type InsertSharedCourse = InferInsertModel<typeof sharedCourses>;
export type SelectCourseReport = InferSelectModel<typeof courseReports>;
export type InsertCourseReport = InferInsertModel<typeof courseReports>;
