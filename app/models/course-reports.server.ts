/**
 * What people reported about a shared course.
 *
 * A REPORT CHANGES NOTHING BY ITSELF. It stands beside the course on the page of the owner, and only the owner
 * takes a course down.
 */
import { and, count, eq, inArray } from 'drizzle-orm';

import type { DictionaryDb } from '#app/lib/dictionary/queries.server';
import type { OwnCourse } from '#app/lib/own-course/format';
import { COURSE_LIMITS, type ReportReason } from '#app/lib/shared-courses/contract';
import { courseReports, sharedCourses } from '#drizzle/schema';

export interface NewReport {
  courseId: string;
  version: number;
  exerciseId: string | null;
  reason: ReportReason;
  text: string | null;
  /** The account of the reporter, and only when they want an answer. */
  reporterUserId: number | null;
}

/**
 * Stores a report about the public version of a course, or about one that it replaced: somebody may have that copy.
 *
 * `not-found` is the answer for every other course, so a report is no way to ask what is waiting. It is also the
 * answer for an old version once nothing of the course is public any more.
 */
export async function reportCourse(db: DictionaryDb, report: NewReport): Promise<'stored' | 'stored-first' | 'not-found' | 'unknown-exercise'> {
  const readable = await db
    .select({ version: sharedCourses.version, state: sharedCourses.state, body: sharedCourses.body })
    .from(sharedCourses)
    .where(and(eq(sharedCourses.courseId, report.courseId), inArray(sharedCourses.state, ['public', 'replaced'])));
  const course = readable.find((row) => row.version === report.version);
  if (!readable.some((row) => row.state === 'public') || course === undefined || course.body === null) return 'not-found';
  if (report.exerciseId !== null && !hasExercise(course.body, report.exerciseId)) return 'unknown-exercise';

  const [open] = await db
    .select({ reports: count() })
    .from(courseReports)
    .where(and(eq(courseReports.courseId, report.courseId), eq(courseReports.state, 'open')));
  // The owner has more than enough to look at. The person who reports needs no other answer for that.
  if ((open?.reports ?? 0) >= COURSE_LIMITS.openReports) return 'stored';

  const [anyOpen] = await db.select({ id: courseReports.id }).from(courseReports).where(eq(courseReports.state, 'open')).limit(1);
  await db.insert(courseReports).values(report);
  // `stored-first`: no report was open, so the owner has not been told that one is.
  return anyOpen === undefined ? 'stored-first' : 'stored';
}

function hasExercise({ parts }: OwnCourse, exerciseId: string): boolean {
  return parts.some((part) => part.items.some((item) => item.id === exerciseId));
}

/** The owner has looked at them. A second click changes nothing. */
export async function closeReports(db: DictionaryDb, { courseId, reportIds }: { courseId: string; reportIds: string[] }): Promise<void> {
  await db
    .update(courseReports)
    .set({ state: 'done', doneAt: new Date() })
    .where(and(eq(courseReports.courseId, courseId), inArray(courseReports.id, reportIds), eq(courseReports.state, 'open')));
}
