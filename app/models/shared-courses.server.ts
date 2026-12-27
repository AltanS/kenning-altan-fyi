/**
 * The courses that learners shared: sending one in, the decisions of the owner, taking one back, and what the
 * public may read.
 *
 * ONE LOCK FOR EVERY WRITE. Sending a course in depends on four other things: whose the id is, whether the
 * content is here already, how many wait, which name it carries. Two decisions can meet, and so can a decision
 * and the author who takes the course back. All of these are rare and take milliseconds, so they stand in one
 * line. A lock per account, per id and per content would be four locks in the right order.
 *
 * THE DATABASE IS A PARAMETER, NEVER AN IMPORT, as in the other models.
 *
 * WHAT ARRIVES HERE IS ALREADY JUDGED, by `app/lib/shared-courses/judge.server.ts`.
 */
import { and, count, desc, eq, inArray, ne, sql, type SQL } from 'drizzle-orm';

import type { LanguageCode } from '#app/i18n/language-prefs';
import type { DictionaryDb } from '#app/lib/dictionary/queries.server';
import type { OwnCourse } from '#app/lib/own-course/format';
import {
  AUTHOR_STATES,
  COURSE_LIMITS,
  courseListSchema,
  type CourseList,
  type CourseQuery,
  type CourseState,
  type OwnSharedCourse,
  type PublicCourse,
  type ShareAnswer,
  type ShareRefusal,
} from '#app/lib/shared-courses/contract';
import { courseReports, sharedCourses, type SelectSharedCourse } from '#drizzle/schema';

/** Any number, as long as nothing else in this database locks on it. */
const SHARED_COURSES_LOCK = 7_266_311;

/** The list of one author is short by nature. This is for the one who makes it long. */
const OWN_COURSES_SHOWN = 200;

function inLine<Result>(db: DictionaryDb, write: (tx: DictionaryDb) => Promise<Result>): Promise<Result> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(${SHARED_COURSES_LOCK})`);
    return write(tx);
  });
}

export interface SharedCourseInput {
  userId: number;
  course: OwnCourse;
  publicName: string | null;
  bytes: number;
  contentHash: string;
  /** The id of the licence that the author ticked in this request. */
  licence: string;
  /** The language of the app of the author, or `null` when the request did not say. */
  uiLang: LanguageCode | null;
}

export type ShareOutcome =
  /** `isFirstWaiting`: nothing waited before, so the owner has not been told that something does. */
  | { taken: true; state: ShareAnswer['state']; isFirstWaiting: boolean }
  | { taken: false; error: Extract<ShareRefusal, 'id-taken' | 'same-content' | 'old-version' | 'name-taken' | 'too-many-waiting'> };

/**
 * Puts a course into the queue of the owner.
 *
 * SENDING THE SAME VERSION TWICE IS NOT AN ERROR while it waits or is public: the answer to the first request can
 * get lost, and the second one then says what the first one said.
 */
export function shareCourse(db: DictionaryDb, input: SharedCourseInput): Promise<ShareOutcome> {
  return inLine(db, async (tx) => {
    const { userId, course, contentHash } = input;
    const versions = await tx
      .select({ userId: sharedCourses.userId, version: sharedCourses.version, state: sharedCourses.state, contentHash: sharedCourses.contentHash, rough: sharedCourses.rough })
      .from(sharedCourses)
      .where(eq(sharedCourses.courseId, course.id))
      .orderBy(desc(sharedCourses.version));
    if (versions.some((row) => row.userId !== userId)) return refused('id-taken');

    const same = versions.find((row) => row.version === course.version && row.contentHash === contentHash);
    if (same?.state === 'waiting' || same?.state === 'public') return { taken: true, state: same.state, isFirstWaiting: false };
    if (await isContentKnown(tx, { userId, contentHash })) return refused('same-content');

    const [newest] = versions;
    const isSentAgain = same?.state === 'withdrawn' && same.version === newest?.version;
    if (newest !== undefined && newest.version >= course.version && !isSentAgain) return refused('old-version');
    if (await isNameOfAnother(tx, input)) return refused('name-taken');
    if ((await countOtherWaiting(tx, input)) >= COURSE_LIMITS.waiting) return refused('too-many-waiting');

    // What the owner marked in the last version stays marked until the owner takes the mark off.
    const isFirstWaiting = !(await isAnyWaiting(tx));
    await putInQueue(tx, { ...input, rough: course.rough || newest?.rough === true });
    return { taken: true, state: 'waiting', isFirstWaiting };
  });
}

function refused(error: Extract<ShareOutcome, { taken: false }>['error']): ShareOutcome {
  return { taken: false, error };
}

/**
 * Whether this content was here before. What was refused or taken down stays refused, whoever sends it. What an
 * author took back may come again from the author and from nobody else.
 */
async function isContentKnown(tx: DictionaryDb, { userId, contentHash }: { userId: number; contentHash: string }): Promise<boolean> {
  const rows = await tx
    .select({ userId: sharedCourses.userId, state: sharedCourses.state })
    .from(sharedCourses)
    .where(eq(sharedCourses.contentHash, contentHash));
  return rows.some((row) => row.userId !== userId || (row.state !== 'withdrawn' && row.state !== 'replaced'));
}

/** A learner who trusts a name must not get the course of somebody else. */
async function isNameOfAnother(tx: DictionaryDb, { userId, publicName }: SharedCourseInput): Promise<boolean> {
  if (publicName === null) return false;
  const [other] = await tx
    .select({ userId: sharedCourses.userId })
    .from(sharedCourses)
    .where(
      and(
        ne(sharedCourses.userId, userId),
        inArray(sharedCourses.state, ['waiting', 'public']),
        sql`lower(${sharedCourses.publicName}) = lower(${publicName})`,
      ),
    )
    .limit(1);
  return other !== undefined;
}

async function isAnyWaiting(tx: DictionaryDb): Promise<boolean> {
  const [one] = await tx.select({ courseId: sharedCourses.courseId }).from(sharedCourses).where(eq(sharedCourses.state, 'waiting')).limit(1);
  return one !== undefined;
}

/** A waiting version of the same course does not count, because the new one takes its place. */
async function countOtherWaiting(tx: DictionaryDb, { userId, course }: SharedCourseInput): Promise<number> {
  const [row] = await tx
    .select({ waiting: count() })
    .from(sharedCourses)
    .where(and(eq(sharedCourses.userId, userId), eq(sharedCourses.state, 'waiting'), ne(sharedCourses.courseId, course.id)));
  return row?.waiting ?? 0;
}

async function putInQueue(tx: DictionaryDb, input: SharedCourseInput & { rough: boolean }): Promise<void> {
  const { userId, course, publicName, bytes, contentHash, licence, uiLang, rough } = input;
  // Nobody but its author has seen it, so nothing points at it.
  const [replaced] = await tx
    .delete(sharedCourses)
    .where(and(eq(sharedCourses.courseId, course.id), eq(sharedCourses.state, 'waiting')))
    .returning({ sharedAt: sharedCourses.sharedAt });

  const { lang, level, explainIn, title, goal } = course;
  const now = new Date();
  const row = {
    userId,
    publicName,
    lang,
    level,
    explainIn,
    title,
    goal,
    body: course,
    bytes,
    rough,
    licence,
    licenceAgreedAt: now,
    contentHash,
    state: 'waiting' as const,
    reason: null,
    // The place in the queue of the owner stays with the course.
    sharedAt: replaced?.sharedAt ?? now,
    changedAt: replaced === undefined ? null : now,
    uiLang,
    decidedAt: null,
    decidedBy: null,
    readBy: null,
    updatedAt: now,
  };
  await tx
    .insert(sharedCourses)
    .values({ courseId: course.id, version: course.version, ...row })
    // Only a version that was taken back can be there. Every other one was answered above.
    .onConflictDoUpdate({ target: [sharedCourses.courseId, sharedCourses.version], set: row });
}

/** Everything that an author sent in, newest first. */
export async function listOwnCourses(db: DictionaryDb, userId: number): Promise<OwnSharedCourse[]> {
  const rows = await db
    .select()
    .from(sharedCourses)
    .where(and(eq(sharedCourses.userId, userId), inArray(sharedCourses.state, [...AUTHOR_STATES])))
    .orderBy(desc(sharedCourses.sharedAt), sharedCourses.courseId, desc(sharedCourses.version))
    .limit(OWN_COURSES_SHOWN);
  return rows.flatMap((row) => {
    const state = AUTHOR_STATES.find((name) => name === row.state);
    if (state === undefined) return [];
    const { courseId, version, title, lang, level, explainIn, publicName, reason } = row;
    return [{ id: courseId, version, title, lang, level, explainIn, sharedBy: publicName, state, reason, day: sinceDay(row) }];
  });
}

/** The day on which a version came into the state that it is in, in UTC. */
export function sinceDay({ state, sharedAt, decidedAt, updatedAt }: Pick<SelectSharedCourse, 'state' | 'sharedAt' | 'decidedAt' | 'updatedAt'>): string {
  if (state === 'waiting') return dayOf(sharedAt);
  // Only taking back and replacing leave no date of their own.
  if (state === 'withdrawn' || state === 'replaced') return dayOf(updatedAt);
  return dayOf(decidedAt ?? updatedAt);
}

function dayOf(moment: Date): string {
  return moment.toISOString().slice(0, 10);
}

/**
 * Takes a course back, the public version and the waiting one, and the ones that were public before. Their content
 * leaves the server with it. What the owner refused or took down stays as it was decided.
 *
 * `not-found` is also the answer for a course of somebody else, so nobody learns that an id exists.
 * `already-decided` means that nothing of it is public or waiting, because it was refused or taken down.
 */
export function takeBackCourse(db: DictionaryDb, { userId, courseId }: { userId: number; courseId: string }): Promise<'withdrawn' | 'not-found' | 'already-decided'> {
  return inLine(db, async (tx) => {
    const isOwn = and(eq(sharedCourses.courseId, courseId), eq(sharedCourses.userId, userId));
    const versions = await tx.select({ state: sharedCourses.state }).from(sharedCourses).where(isOwn);
    if (versions.length === 0) return 'not-found';

    const taken = await tx
      .update(sharedCourses)
      .set({ state: 'withdrawn', body: null, updatedAt: new Date() })
      .where(and(isOwn, inArray(sharedCourses.state, ['waiting', 'public', 'replaced'])))
      .returning({ version: sharedCourses.version });
    if (taken.length === 0) return versions.some((row) => row.state === 'withdrawn') ? 'withdrawn' : 'already-decided';

    await closeReportsOf(tx, courseId);
    return 'withdrawn';
  });
}

export interface Decision {
  courseId: string;
  /** The version that the owner has read. Another one may wait by now, and it is not the one they decided about. */
  version: number;
  /** The account of the owner. */
  decidedBy: number;
}

/** `too-late`: somebody else decided, the author took it back, or a newer version took its place. */
export type DecisionOutcome = 'done' | 'too-late';

/**
 * Makes a waiting version public. The version that was public until now is replaced in the same moment.
 *
 * `read_by` STAYS NULL. The owner looks for abuse and does not vouch for the language, so nobody may say here that a
 * person has read the course.
 */
export function publishCourse(db: DictionaryDb, decision: Decision): Promise<DecisionOutcome> {
  return inLine(db, async (tx) => {
    const [waiting] = await tx.select({ version: sharedCourses.version }).from(sharedCourses).where(isVersion(decision, 'waiting'));
    if (waiting === undefined) return 'too-late';

    await tx
      .update(sharedCourses)
      .set({ state: 'replaced', updatedAt: new Date() })
      .where(and(eq(sharedCourses.courseId, decision.courseId), eq(sharedCourses.state, 'public')));
    return decide(tx, { decision, from: 'waiting', to: 'public', reason: null });
  });
}

/** Refuses a waiting version. A public one of the same course stays. */
export function refuseCourse(db: DictionaryDb, { reason, ...decision }: Decision & { reason: string }): Promise<DecisionOutcome> {
  return inLine(db, (tx) => decide(tx, { decision, from: 'waiting', to: 'refused', reason }));
}

/** Takes a public version away. A waiting one of the same course stays in the queue. */
export function takeDownCourse(db: DictionaryDb, { reason, ...decision }: Decision & { reason: string }): Promise<DecisionOutcome> {
  return inLine(db, async (tx) => {
    const outcome = await decide(tx, { decision, from: 'public', to: 'taken-down', reason });
    if (outcome === 'done') await closeReportsOf(tx, decision.courseId);
    return outcome;
  });
}

/**
 * Says whether learners read "Has rough words" at this version. The owner can add the mark to a course and take their
 * own mark off again, but not deny what the author says.
 */
export function markRough(db: DictionaryDb, { courseId, version, rough }: Omit<Decision, 'decidedBy'> & { rough: boolean }): Promise<DecisionOutcome> {
  return inLine(db, async (tx) => {
    const marked = await tx
      .update(sharedCourses)
      .set({ rough: sql`${rough} or (${sharedCourses.body} ->> 'rough')::boolean`, updatedAt: new Date() })
      .where(and(eq(sharedCourses.courseId, courseId), eq(sharedCourses.version, version), inArray(sharedCourses.state, ['waiting', 'public'])))
      .returning({ version: sharedCourses.version });
    return marked.length === 0 ? 'too-late' : 'done';
  });
}

interface Step {
  decision: Decision;
  from: CourseState;
  to: CourseState;
  reason: string | null;
}

async function decide(tx: DictionaryDb, { decision, from, to, reason }: Step): Promise<DecisionOutcome> {
  const now = new Date();
  const decided = await tx
    .update(sharedCourses)
    .set({ state: to, reason, decidedAt: now, decidedBy: decision.decidedBy, updatedAt: now })
    .where(isVersion(decision, from))
    .returning({ version: sharedCourses.version });
  return decided.length === 0 ? 'too-late' : 'done';
}

function isVersion({ courseId, version }: Decision, state: CourseState): SQL | undefined {
  return and(eq(sharedCourses.courseId, courseId), eq(sharedCourses.version, version), eq(sharedCourses.state, state));
}

/** Nobody can read the course any more, so nothing is left to do about them. */
async function closeReportsOf(tx: DictionaryDb, courseId: string): Promise<void> {
  await tx
    .update(courseReports)
    .set({ state: 'done', doneAt: new Date() })
    .where(and(eq(courseReports.courseId, courseId), eq(courseReports.state, 'open')));
}

/** One page of the public list, newest first. */
export async function listPublicCourses(db: DictionaryDb, { lang, level, explainIn, page }: CourseQuery): Promise<CourseList> {
  const isWanted = and(
    eq(sharedCourses.state, 'public'),
    lang === undefined ? undefined : eq(sharedCourses.lang, lang),
    level === undefined ? undefined : eq(sharedCourses.level, level),
    explainIn === undefined ? undefined : eq(sharedCourses.explainIn, explainIn),
  );
  const [counted] = await db.select({ total: count() }).from(sharedCourses).where(isWanted);
  const { body } = sharedCourses;
  const rows = await db
    .select({
      id: sharedCourses.courseId,
      version: sharedCourses.version,
      title: sharedCourses.title,
      goal: sharedCourses.goal,
      lang: sharedCourses.lang,
      level: sharedCourses.level,
      explainIn: sharedCourses.explainIn,
      // Counted inside Postgres, or a list of 24 lines would first carry a megabyte of courses to this process.
      parts: sql`jsonb_array_length(${body} -> 'parts')`,
      exercises: sql`(select sum(jsonb_array_length(part -> 'items'))::int from jsonb_array_elements(${body} -> 'parts') as part)`,
      sharedBy: sharedCourses.publicName,
      readBy: sharedCourses.readBy,
      rough: sharedCourses.rough,
      contentHash: sharedCourses.contentHash,
      day: sql`to_char(${sharedCourses.decidedAt} at time zone 'UTC', 'YYYY-MM-DD')`,
    })
    .from(sharedCourses)
    .where(isWanted)
    .orderBy(desc(sharedCourses.decidedAt), sharedCourses.courseId)
    .limit(COURSE_LIMITS.page)
    .offset((page - 1) * COURSE_LIMITS.page);

  const total = counted?.total ?? 0;
  return courseListSchema.parse({ courses: rows, page, pages: Math.max(Math.ceil(total / COURSE_LIMITS.page), 1), total });
}

/** The public version of a course, or `null`. No other version is ever given out here. */
export async function readPublicCourse(db: DictionaryDb, courseId: string): Promise<PublicCourse | null> {
  const [row] = await db
    .select()
    .from(sharedCourses)
    .where(and(eq(sharedCourses.courseId, courseId), eq(sharedCourses.state, 'public')));
  if (row === undefined) return null;
  const { body: course, publicName: sharedBy, readBy, rough, licence } = row;
  if (course === null) throw new Error(`The public course ${courseId} has no body`);
  return { course, sharedBy, readBy, rough, day: sinceDay(row), licence };
}

export interface QueueCounts {
  waiting: number;
  openReports: number;
}

/** What waits for the owner, for the navigation of `/super`. */
export async function countQueue(db: DictionaryDb): Promise<QueueCounts> {
  const [waiting, open] = await Promise.all([
    db.select({ total: count() }).from(sharedCourses).where(eq(sharedCourses.state, 'waiting')),
    db.select({ total: count() }).from(courseReports).where(eq(courseReports.state, 'open')),
  ]);
  return { waiting: waiting[0]?.total ?? 0, openReports: open[0]?.total ?? 0 };
}
