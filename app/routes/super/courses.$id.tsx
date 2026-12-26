import type { Route } from './+types/courses.$id';
import { useId, useState, type ReactNode } from 'react';
import { useNavigation } from 'react-router';
import { parseWithZod } from '@conform-to/zod/v4';
import { z } from 'zod';

import { ExplainText } from '#app/components/practice/text/explain-text';
import { ReadCourse } from '#app/components/own-course/course-reader';
import { CourseFacts } from '#app/components/shared-courses/course-facts';
import { ReportList, ReportsAtExercise } from '#app/components/shared-courses/course-reports';
import { CourseVerdict } from '#app/components/shared-courses/course-verdict';
import { Switch } from '#app/components/ui/switch';
import type { OwnCourse, OwnItem } from '#app/lib/own-course/format';
import { COURSE_LIMITS, courseIdSchema } from '#app/lib/shared-courses/contract';
import { DECISION_REASON_IDS, DECISION_REASONS, INTENT } from '#app/lib/shared-courses/decision';
import { withReported, type CourseNews } from '#app/lib/shared-courses/what-is-new';
import { requireSuperadmin } from '#app/middleware/auth';
import { closeReports } from '#app/models/course-reports.server';
import { readCourseUnderReview, type ReportLine } from '#app/models/course-review.server';
import { publishCourse, refuseCourse, takeDownCourse, type DecisionOutcome } from '#app/models/shared-courses.server';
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
  const about = { courseId, version: decision.version, decidedBy };
  if (decision.intent === INTENT.PUBLISH) return publishCourse(db, about);
  const reason = `${DECISION_REASONS[decision.reason]} ${decision.text}`.trim();
  if (reason === '') return 'no-reason';
  return decision.intent === INTENT.REFUSE ? refuseCourse(db, { ...about, reason }) : takeDownCourse(db, { ...about, reason });
}

function NewsSwitch({ count, isOn, onChange }: { count: number; isOn: boolean; onChange: (isOn: boolean) => void }) {
  const id = useId();
  return (
    <div className="mt-3 flex min-h-11 items-center gap-3 text-sm">
      <Switch id={id} checked={isOn} onCheckedChange={onChange} />
      <label htmlFor={id} className="cursor-pointer">
        Show only what is new ({count})
      </label>
    </div>
  );
}

interface ReadingProps {
  course: OwnCourse;
  news: CourseNews | null;
  reports: ReportLine[];
  isBusy: boolean;
}

function Reading({ course, news, reports, isBusy }: ReadingProps) {
  const [isNewOnly, setIsNewOnly] = useState(false);
  const exerciseIds = new Set(course.parts.flatMap((part) => part.items.map((item) => item.id)));
  const below = ({ id }: OwnItem): ReactNode => {
    const about = reports.filter((report) => report.exerciseId === id);
    return about.length === 0 ? null : <ReportsAtExercise reports={about} isBusy={isBusy} />;
  };
  return (
    <>
      {news !== null && <NewsSwitch count={news.parts.length + news.exercises.length + (news.isDialogueNew ? 1 : 0)} isOn={isNewOnly} onChange={setIsNewOnly} />}
      {reports.length > 0 && <ReportList reports={reports} isBusy={isBusy} exerciseIds={exerciseIds} />}
      <ReadCourse course={course} only={isNewOnly && news !== null ? withReported(news, reports) : null} below={below} />
    </>
  );
}

export default function SuperCourse({ loaderData: found, actionData }: Route.ComponentProps) {
  const { course, news, reports, title } = found;
  const navigation = useNavigation();
  const sending = navigation.formData?.get('intent')?.toString() ?? null;
  const problem = actionData === undefined || actionData.error === null ? null : { intent: actionData.intent, error: actionData.error };

  return (
    <div className="mx-auto w-full max-w-3xl">
      <h2 className="text-[1.75rem] leading-tight font-semibold tracking-tight text-balance wrap-anywhere">{title}</h2>
      {course !== null && (
        <p lang={course.explainIn} className="mt-2 max-w-[60ch] text-[1.0625rem] wrap-anywhere">
          <ExplainText text={course.goal} lang={course.lang} />
        </p>
      )}
      <CourseFacts found={found} />
      {/* The key puts the switch back when the owner goes on to another version. */}
      {course !== null && <Reading key={`${found.courseId} ${found.version}`} course={course} news={news} reports={reports} isBusy={sending !== null} />}
      {course === null && <p className="mt-8 text-sm text-muted-foreground">The author took it back. Its content is not on the server any more.</p>}
      <CourseVerdict found={found} sending={sending} problem={problem} />
    </div>
  );
}
