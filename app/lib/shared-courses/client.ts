/**
 * The six calls of the community, from the browser. Every answer goes through a schema, and a course also
 * through the checks of the device (device-check.ts). Nothing here throws for what the server or the network does.
 */
import { z } from 'zod';

import { jsonValueSchema, type JsonValue } from '#app/lib/json';
import type { OwnCourse } from '#app/lib/own-course/format';
import {
  COURSES_PATH,
  courseListSchema,
  ownSharedCoursesSchema,
  publicCourseSchema,
  reportAnswerSchema,
  shareAnswerSchema,
  shareRefusalSchema,
  takeBackAnswerSchema,
  type CourseFault,
  type CourseList,
  type CourseQuery,
  type OwnSharedCourse,
  type PublicCourse,
  type ReportRequest,
  type ShareAnswer,
  type ShareRefusal,
  type ShareRequest,
} from './contract';
import { readSharedCourse } from './device-check';
import { send, type Fetch, type Problem, type Reply } from './transport';

export type { Problem } from './transport';

export type Answer<Value, Why = Problem> = { ok: true; value: Value } | { ok: false; problem: Why };
/** `bad-course`: a course came, and it must not be put on the shelf. */
export type CourseProblem = Problem | 'bad-course';
export type ShareAnswerOrNot =
  | { ok: true; value: ShareAnswer }
  | { ok: false; problem: Problem | ShareRefusal; faults: CourseFault[] };
export type TakeBackProblem = Problem | 'already-decided';

export interface CoursesClient {
  list: (query: CourseQuery) => Promise<Answer<CourseList>>;
  get: (courseId: string) => Promise<Answer<PublicCourse, CourseProblem>>;
  mine: (input: { userId: number }) => Promise<Answer<OwnSharedCourse[]>>;
  share: (input: { userId: number; request: ShareRequest }) => Promise<ShareAnswerOrNot>;
  takeBack: (input: { userId: number; courseId: string }) => Promise<Answer<null, TakeBackProblem>>;
  /** `userId` goes with a report that wants an answer, and with no other. */
  report: (input: { courseId: string; request: ReportRequest; userId?: number }) => Promise<Answer<null>>;
}

const courseAnswerSchema = publicCourseSchema.extend({ course: jsonValueSchema });

function parsed<Value>(reply: Reply, schema: z.ZodType<Value>): Answer<Value> {
  if (!reply.ok) return { ok: false, problem: reply.problem };
  const read = schema.safeParse(reply.json);
  return read.success ? { ok: true, value: read.data } : { ok: false, problem: 'failed' };
}

function queryOf({ lang, level, explainIn, page }: CourseQuery): string {
  const params = new URLSearchParams();
  if (lang !== undefined) params.set('lang', lang);
  if (level !== undefined) params.set('level', level);
  if (explainIn !== undefined) params.set('explainIn', explainIn);
  params.set('page', String(page));
  return params.toString();
}

const pathOf = (courseId: string, action = ''): string => `${COURSES_PATH}/${encodeURIComponent(courseId)}${action}`;

/** The answer for one course, or why it cannot be used. A course under another id would replace one of the reader's. */
function courseIn(reply: Reply, courseId: string): Answer<PublicCourse, CourseProblem> {
  const answer = parsed(reply, courseAnswerSchema);
  if (!answer.ok) return answer;
  const course: OwnCourse | null = readSharedCourse(answer.value.course);
  if (course === null || course.id !== courseId) return { ok: false, problem: 'bad-course' };
  return { ok: true, value: { ...answer.value, course } };
}

function sharedIn(reply: Reply): ShareAnswerOrNot {
  if (reply.ok) {
    const answer = parsed(reply, shareAnswerSchema);
    return answer.ok ? answer : { ...answer, faults: [] };
  }
  const refusal = shareRefusalSchema.safeParse(reply.json);
  return refusal.success ?
      { ok: false, problem: refusal.data.error, faults: refusal.data.faults ?? [] }
    : { ok: false, problem: reply.problem, faults: [] };
}

const alreadyDecidedSchema = z.object({ error: z.literal('already-decided') });

function takenBackIn(reply: Reply): Answer<null, TakeBackProblem> {
  if (!reply.ok && alreadyDecidedSchema.safeParse(reply.json).success) return { ok: false, problem: 'already-decided' };
  const answer = parsed(reply, takeBackAnswerSchema);
  return answer.ok ? { ok: true, value: null } : answer;
}

export function createCoursesClient(fetch: Fetch = (input, init) => globalThis.fetch(input, init)): CoursesClient {
  return {
    list: async (query) => parsed(await send({ path: `${COURSES_PATH}?${queryOf(query)}` }, fetch), courseListSchema),
    get: async (courseId) => courseIn(await send({ path: pathOf(courseId) }, fetch), courseId),
    mine: async ({ userId }) => {
      const answer = parsed(await send({ path: `${COURSES_PATH}/mine`, userId }, fetch), ownSharedCoursesSchema);
      return answer.ok ? { ok: true, value: answer.value.courses } : answer;
    },
    share: async ({ userId, request }) => {
      const body: JsonValue = jsonValueSchema.parse(request);
      return sharedIn(await send({ path: `${COURSES_PATH}/share`, userId, body }, fetch));
    },
    takeBack: async ({ userId, courseId }) => takenBackIn(await send({ path: pathOf(courseId, '/take-back'), userId, body: null }, fetch)),
    report: async ({ courseId, request, userId }) => {
      const body: JsonValue = jsonValueSchema.parse(request);
      const answer = parsed(await send({ path: pathOf(courseId, '/report'), userId, body }, fetch), reportAnswerSchema);
      return answer.ok ? { ok: true, value: null } : answer;
    },
  };
}

export const coursesClient: CoursesClient = createCoursesClient();
