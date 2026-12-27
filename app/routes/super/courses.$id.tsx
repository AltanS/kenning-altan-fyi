import type { Route } from './+types/courses.$id';
import { useNavigation } from 'react-router';
import { parseWithZod } from '@conform-to/zod/v4';
import { z } from 'zod';

import { CourseReview } from '#app/components/shared-courses/course-review';
import { COURSE_LIMITS, courseIdSchema } from '#app/lib/shared-courses/contract';
import { DECISION_REASON_IDS, DECISION_REASONS, INTENT } from '#app/lib/shared-courses/decision';
import { requireSuperadmin } from '#app/middleware/auth';
import { closeReports } from '#app/models/course-reports.server';
import { readCourseUnderReview } from '#app/models/course-review.server';
import { markRough, publishCourse, refuseCourse, takeDownCourse, type DecisionOutcome } from '#app/models/shared-courses.server';
import { tellAuthor } from '#app/services/course-mail.server';
import { getRawDb } from '#drizzle/db';

export const handle = {
  title: 'Shared courses',
  backTo: '/super/courses',
};

// =============================================================================
// One shared course, and the decision about it
// =============================================================================
// Nobody sees a course before the owner has said yes here, and nobody else can
// say it: the loader and the action ask for the superadmin themselves, beside
// the `_super` layout.
//
// A DECISION NAMES THE VERSION THAT WAS READ. If the author took it back, or a
// newer one took its place, or somebody else was faster, the answer says so and
// nothing changes.
//
// NO MAIL ADDRESS STANDS HERE. A person who wants an answer to a report is shown
// as the number of the account.
//
// ENGLISH INLINE, LIKE EVERY OTHER `/super/` SCREEN. Only the reader of the course
// speaks the language of the app, because learners read with it too.
// =============================================================================

const version = z.number().int();
const refusal = {
  version,
  reason: z.enum(DECISION_REASON_IDS),
  text: z.string().trim().max(COURSE_LIMITS.reasonText).default(''),
};
const decisionSchema = z.discriminatedUnion('intent', [
  z.object({ intent: z.literal(INTENT.PUBLISH), version }),
  z.object({ intent: z.literal(INTENT.REFUSE), ...refusal }),
  z.object({ intent: z.literal(INTENT.TAKE_DOWN), ...refusal }),
  z.object({ intent: z.literal(INTENT.ROUGH), version, rough: z.enum(['yes', 'no']) }),
  z.object({ intent: z.literal(INTENT.REPORT_DONE), reportId: z.array(z.uuid()).min(1).max(COURSE_LIMITS.openReports) }),
]);
type SentDecision = z.output<typeof decisionSchema>;

export async function loader({ request, params }: Route.LoaderArgs) {
  await requireSuperadmin(request);
  const courseId = readCourseId(params.id);
  const wanted = Number(new URL(request.url).searchParams.get('version'));
  const db = getRawDb();
  const found = await readCourseUnderReview(db, { courseId, version: Number.isInteger(wanted) && wanted > 0 ? wanted : null });
  if (found === null) throw new Response('Not Found', { status: 404 });
  return found;
}

export async function action({ request, params }: Route.ActionArgs) {
  const { id: decidedBy } = await requireSuperadmin(request);
  const courseId = readCourseId(params.id);
  const submission = parseWithZod(await request.formData(), { schema: decisionSchema });
  if (submission.status !== 'success') return { intent: null, error: 'Nothing was changed. The form could not be read.' };

  const outcome = await carryOut({ decision: submission.value, courseId, decidedBy });
  if (outcome === 'done') await tellAuthorOf(submission.value, courseId);
  return { intent: submission.value.intent, error: ANSWERS[outcome] };
}

const ANSWERS = {
  done: null,
  'too-late': 'Nothing was changed. This version is not in that state any more.',
  'no-reason': 'Nothing was changed. Write a reason, the author reads it.',
} as const satisfies Record<DecisionOutcome | 'no-reason', string | null>;

function readCourseId(sent: string): string {
  const id = courseIdSchema.safeParse(sent);
  if (!id.success) throw new Response('Not Found', { status: 404 });
  return id.data;
}

const MAILED = {
  [INTENT.PUBLISH]: 'public',
  [INTENT.REFUSE]: 'refused',
  [INTENT.TAKE_DOWN]: 'takenDown',
} as const;

/** The mark for rough words and a closed report are no decision about the course, so they send nothing. */
async function tellAuthorOf(sent: SentDecision, courseId: string): Promise<void> {
  if (sent.intent === INTENT.ROUGH || sent.intent === INTENT.REPORT_DONE) return;
  await tellAuthor({ courseId, version: sent.version, decision: MAILED[sent.intent] });
}

interface Order {
  decision: SentDecision;
  courseId: string;
  decidedBy: number;
}

async function carryOut({ decision, courseId, decidedBy }: Order): Promise<keyof typeof ANSWERS> {
  const db = getRawDb();
  if (decision.intent === INTENT.REPORT_DONE) {
    await closeReports(db, { courseId, reportIds: decision.reportId });
    return 'done';
  }
  if (decision.intent === INTENT.ROUGH) return markRough(db, { courseId, version: decision.version, rough: decision.rough === 'yes' });
  const about = { courseId, version: decision.version, decidedBy };
  if (decision.intent === INTENT.PUBLISH) return publishCourse(db, about);
  const reason = `${DECISION_REASONS[decision.reason]} ${decision.text}`.trim();
  if (reason === '') return 'no-reason';
  return decision.intent === INTENT.REFUSE ? refuseCourse(db, { ...about, reason }) : takeDownCourse(db, { ...about, reason });
}

export default function SuperCourse({ loaderData, actionData }: Route.ComponentProps) {
  const sending = useNavigation().formData?.get('intent')?.toString() ?? null;
  const problem = actionData === undefined || actionData.error === null ? null : { intent: actionData.intent, error: actionData.error };
  return <CourseReview found={loaderData} sending={sending} problem={problem} />;
}
