/**
 * What the owner of the server reads on `/super/courses`: what waits, what somebody reported, what is public, and
 * one course with everything that helps to decide about it.
 *
 * NO MAIL ADDRESS IS READ HERE, not of an author and not of a person who reports. How many courses of an account
 * were good and how old it is says what a decision needs.
 */
import { and, asc, count, desc, eq } from 'drizzle-orm';

import type { DictionaryDb } from '#app/lib/dictionary/queries.server';
import type { OwnCourse } from '#app/lib/own-course/format';
import type { CourseState, ReportReason } from '#app/lib/shared-courses/contract';
import { checkExercises, type ExerciseCheck } from '#app/lib/shared-courses/judge.server';
import { whatIsNew, type CourseNews } from '#app/lib/shared-courses/what-is-new';
import { sinceDay } from '#app/models/shared-courses.server';
import { courseReports, sharedCourses, users, type SelectSharedCourse } from '#drizzle/schema';

/** Lines in one section of the list. */
const LINES_SHOWN = 200;

export interface ReviewLine {
  courseId: string;
  version: number;
  title: string;
  lang: SelectSharedCourse['lang'];
  level: SelectSharedCourse['level'];
  explainIn: SelectSharedCourse['explainIn'];
  publicName: string | null;
  day: string;
  /** The day on which a newer version took the place of the waiting one, or `null`. */
  changedDay: string | null;
}

export interface ReportLine {
  id: string;
  courseId: string;
  version: number;
  title: string;
  exerciseId: string | null;
  reason: ReportReason;
  text: string | null;
  /** The number of the account that wants an answer, or `null`. */
  answerTo: number | null;
  day: string;
}

export interface Review {
  /** Oldest first. */
  waiting: ReviewLine[];
  /** Oldest first. */
  reports: ReportLine[];
  /** Newest first. */
  published: ReviewLine[];
}

export async function readReview(db: DictionaryDb): Promise<Review> {
  const [waiting, reports, published] = await Promise.all([
    readLines(db, 'waiting').orderBy(asc(sharedCourses.sharedAt), sharedCourses.courseId),
    readOpenReports(db),
    readLines(db, 'public').orderBy(desc(sharedCourses.decidedAt), sharedCourses.courseId),
  ]);
  return { waiting: waiting.map(asLine), reports, published: published.map(asLine) };
}

function readLines(db: DictionaryDb, state: CourseState) {
  const { courseId, version, title, lang, level, explainIn, publicName, sharedAt, decidedAt, updatedAt, changedAt } = sharedCourses;
  return db
    .select({ courseId, version, title, lang, level, explainIn, publicName, state: sharedCourses.state, sharedAt, decidedAt, updatedAt, changedAt })
    .from(sharedCourses)
    .where(eq(sharedCourses.state, state))
    .limit(LINES_SHOWN)
    .$dynamic();
}

function asLine(row: Awaited<ReturnType<typeof readLines>>[number]): ReviewLine {
  const { courseId, version, title, lang, level, explainIn, publicName } = row;
  return { courseId, version, title, lang, level, explainIn, publicName, day: sinceDay(row), changedDay: changedDayOf(row) };
}

/** Only a waiting version says it: after the decision the owner has read what there is. */
function changedDayOf({ state, changedAt }: Pick<SelectSharedCourse, 'state' | 'changedAt'>): string | null {
  return state === 'waiting' && changedAt !== null ? changedAt.toISOString().slice(0, 10) : null;
}

async function readOpenReports(db: DictionaryDb, courseId?: string): Promise<ReportLine[]> {
  const rows = await db
    .select({
      id: courseReports.id,
      courseId: courseReports.courseId,
      version: courseReports.version,
      title: sharedCourses.title,
      exerciseId: courseReports.exerciseId,
      reason: courseReports.reason,
      text: courseReports.text,
      answerTo: courseReports.reporterUserId,
      createdAt: courseReports.createdAt,
    })
    .from(courseReports)
    .innerJoin(sharedCourses, and(eq(sharedCourses.courseId, courseReports.courseId), eq(sharedCourses.version, courseReports.version)))
    .where(and(eq(courseReports.state, 'open'), courseId === undefined ? undefined : eq(courseReports.courseId, courseId)))
    .orderBy(asc(courseReports.createdAt))
    .limit(LINES_SHOWN);
  return rows.map(({ createdAt, ...row }) => Object.assign(row, { day: createdAt.toISOString().slice(0, 10) }));
}

export interface CourseUnderReview {
  courseId: string;
  version: number;
  state: CourseState;
  title: string;
  day: string;
  changedDay: string | null;
  /** `null` once the author took it back. */
  course: OwnCourse | null;
  /** What the checker of today says, not what it said when the course came in. */
  check: ExerciseCheck | null;
  bytes: number;
  /** Whether learners read "Has rough words". What the author says stands in the course. */
  rough: boolean;
  publicName: string | null;
  reason: string | null;
  licence: string;
  /** The version that others see now, when it is another one. */
  publicVersion: number | null;
  /** Against the last version that others could have. `null` for the first one, where everything is new. */
  news: CourseNews | null;
  author: AuthorRecord;
  /** The open ones, about every version of the course. */
  reports: ReportLine[];
}

export interface AuthorRecord {
  public: number;
  refused: number;
  takenDown: number;
  accountSince: string;
}

/** One version of a course. Without a number it is the one that waits, else the public one, else the newest. */
export async function readCourseUnderReview(db: DictionaryDb, { courseId, version }: { courseId: string; version: number | null }): Promise<CourseUnderReview | null> {
  const versions = await db.select().from(sharedCourses).where(eq(sharedCourses.courseId, courseId)).orderBy(desc(sharedCourses.version));
  const inState = (state: CourseState) => versions.find((row) => row.state === state);
  const row = version === null ? (inState('waiting') ?? inState('public') ?? versions[0]) : versions.find((entry) => entry.version === version);
  if (row === undefined) return null;

  const [author, reports, check] = await Promise.all([
    readAuthor(db, row.userId),
    readOpenReports(db, courseId),
    row.body === null ? null : checkExercises(row.body),
  ]);
  const { state, title, body: course, bytes, rough, publicName, reason, licence } = row;
  const publicVersion = inState('public')?.version ?? null;
  // The versions come newest first.
  const before = versions.find((entry) => entry.version < row.version && (entry.state === 'public' || entry.state === 'replaced'));
  return {
    courseId,
    version: row.version,
    state,
    title,
    day: sinceDay(row),
    changedDay: changedDayOf(row),
    course,
    check,
    bytes,
    rough,
    publicName,
    reason,
    licence,
    publicVersion: publicVersion === row.version ? null : publicVersion,
    news: course === null || before === undefined || before.body === null ? null : whatIsNew({ now: course, before: before.body }),
    author,
    reports,
  };
}

async function readAuthor(db: DictionaryDb, userId: number): Promise<AuthorRecord> {
  const counted = await db
    .select({ state: sharedCourses.state, versions: count() })
    .from(sharedCourses)
    .where(eq(sharedCourses.userId, userId))
    .groupBy(sharedCourses.state);
  const [account] = await db.select({ createdAt: users.createdAt }).from(users).where(eq(users.id, userId));
  if (account === undefined) throw new Error('A shared course has no author');
  const inState = (state: CourseState) => counted.find((row) => row.state === state)?.versions ?? 0;
  return {
    public: inState('public'),
    refused: inState('refused'),
    takenDown: inState('taken-down'),
    accountSince: account.createdAt.toISOString().slice(0, 10),
  };
}
