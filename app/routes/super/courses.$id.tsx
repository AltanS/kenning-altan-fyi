import type { Route } from './+types/courses.$id';
import { Form, useNavigation } from 'react-router';
import { parseWithZod } from '@conform-to/zod/v4';
import { z } from 'zod';

import { Link } from '#app/components/link';
import { CourseText } from '#app/components/shared-courses/course-text';
import { Button } from '#app/components/ui/button';
import { Input } from '#app/components/ui/input';
import { Label } from '#app/components/ui/label';
import { Textarea } from '#app/components/ui/textarea';
import { parsePublicName } from '#app/lib/authorship/public-name';
import { languageName } from '#app/lib/dictionary/languages';
import { COURSE_LIMITS, courseIdSchema } from '#app/lib/shared-courses/contract';
import { requireSuperadmin } from '#app/middleware/auth';
import { closeReport } from '#app/models/course-reports.server';
import { readCourseUnderReview, type CourseUnderReview, type ReportLine } from '#app/models/course-review.server';
import { publishCourse, refuseCourse, takeDownCourse, type DecisionOutcome } from '#app/models/shared-courses.server';
import { getRawDb } from '#drizzle/db';

export const handle = {
  title: 'Shared courses',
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
// ENGLISH INLINE, LIKE EVERY OTHER `/super/` SCREEN.
// =============================================================================

const INTENT = { PUBLISH: 'publish', REFUSE: 'refuse', TAKE_DOWN: 'take-down', REPORT_DONE: 'report-done' } as const;

/** What the author reads first. The words of the owner come after it. */
const REASONS = {
  language: 'The language in it is wrong.',
  insult: 'It insults or threatens people.',
  advert: 'It is an advert.',
  private: 'It names a private person.',
  copied: 'It is copied.',
  other: '',
} as const;

const version = z.number().int();
const refusal = {
  version,
  reason: z.enum(['language', 'insult', 'advert', 'private', 'copied', 'other']),
  text: z.string().trim().max(COURSE_LIMITS.reasonText).default(''),
};
const decisionSchema = z.discriminatedUnion('intent', [
  z.object({ intent: z.literal(INTENT.PUBLISH), version, hasRead: z.boolean().default(false), readBy: z.string().default('') }),
  z.object({ intent: z.literal(INTENT.REFUSE), ...refusal }),
  z.object({ intent: z.literal(INTENT.TAKE_DOWN), ...refusal }),
  z.object({ intent: z.literal(INTENT.REPORT_DONE), reportId: z.uuid() }),
]);
type SentDecision = z.output<typeof decisionSchema>;

export async function loader({ request, params }: Route.LoaderArgs) {
  await requireSuperadmin(request);
  const courseId = readCourseId(params.id);
  const wanted = Number(new URL(request.url).searchParams.get('version'));
  const found = await readCourseUnderReview(getRawDb(), { courseId, version: Number.isInteger(wanted) && wanted > 0 ? wanted : null });
  if (found === null) throw new Response('Not Found', { status: 404 });
  return found;
}

export async function action({ request, params }: Route.ActionArgs) {
  const { id: decidedBy } = await requireSuperadmin(request);
  const courseId = readCourseId(params.id);
  const submission = parseWithZod(await request.formData(), { schema: decisionSchema });
  if (submission.status !== 'success') return { error: 'Nothing was changed. The form could not be read.' };

  const outcome = await carryOut({ decision: submission.value, courseId, decidedBy });
  return { error: ANSWERS[outcome] };
}

const ANSWERS = {
  done: null,
  'too-late': 'Nothing was changed. This version is not in that state any more.',
  'no-name': 'Nothing was changed. Your name needs 2 to 32 letters, and no title such as "admin".',
  'no-reason': 'Nothing was changed. Write a reason, the author reads it.',
} as const satisfies Record<DecisionOutcome | 'no-name' | 'no-reason', string | null>;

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
    await closeReport(db, decision.reportId);
    return 'done';
  }
  const about = { courseId, version: decision.version, decidedBy };
  if (decision.intent === INTENT.PUBLISH) {
    const readBy = decision.hasRead ? parsePublicName(decision.readBy) : null;
    if (decision.hasRead && readBy === null) return 'no-name';
    return publishCourse(db, { ...about, readBy });
  }
  const reason = `${REASONS[decision.reason]} ${decision.text}`.trim();
  if (reason === '') return 'no-reason';
  return decision.intent === INTENT.REFUSE ? refuseCourse(db, { ...about, reason }) : takeDownCourse(db, { ...about, reason });
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex gap-4 border-b py-2 text-sm">
      <dt className="w-24 shrink-0 text-muted-foreground">{label}</dt>
      <dd className="min-w-0 break-words">{children}</dd>
    </div>
  );
}

function Facts({ found }: { found: CourseUnderReview }) {
  const { course, check, bytes, author, publicName, readBy, reason, licence, publicVersion } = found;
  return (
    <dl className="border-t">
      {course !== null && (
        <Row label="Course">
          {languageName(course.lang, 'en')}, {course.level}, explained in {languageName(course.explainIn, 'en')},{' '}
          {publicName === null ? 'no name given' : `by ${publicName}`}
        </Row>
      )}
      <Row label="State">
        Version {found.version}, {found.state} since {found.day}
        {publicVersion !== null && `. Others see version ${publicVersion}`}
        {reason !== null && `. The reason: ${reason}`}
      </Row>
      {check !== null && (
        <Row label="Server">
          The server read it again: {check.total - check.faults.length} of {check.total} exercises pass, {Math.ceil(bytes / 1000)} of 60 KB.
          {check.faults.map(({ at, says }) => ` ${at}: ${says}.`)}
        </Row>
      )}
      <Row label="Author">
        {author.public} public, {author.refused} refused, {author.takenDown} taken down, account since {author.accountSince}
      </Row>
      <Row label="Read by">{readBy ?? 'nobody yet'}</Row>
      <Row label="Licence">{licence}</Row>
    </dl>
  );
}

function PublishForm({ found, isBusy }: { found: CourseUnderReview; isBusy: boolean }) {
  const language = found.course === null ? 'this language' : languageName(found.course.lang, 'en');
  return (
    <Form method="post" className="space-y-3">
      <input type="hidden" name="version" value={found.version} />
      <div className="flex flex-wrap items-center gap-3">
        <input id="has-read" type="checkbox" name="hasRead" className="size-4" />
        <Label htmlFor="has-read">I speak {language} well and have read all of it. Show my name:</Label>
        <Input name="readBy" aria-label="My name" maxLength={32} autoComplete="off" className="w-48" />
      </div>
      <Button type="submit" name="intent" value={INTENT.PUBLISH} pending={isBusy}>
        Make it public
      </Button>
    </Form>
  );
}

/** Refuse or take down. The author reads the reason and the text after it. */
function ReasonForm({ found, isBusy, intent }: { found: CourseUnderReview; isBusy: boolean; intent: typeof INTENT.REFUSE | typeof INTENT.TAKE_DOWN }) {
  return (
    <Form method="post" className="space-y-3">
      <input type="hidden" name="version" value={found.version} />
      <fieldset className="space-y-2">
        <legend className="text-sm font-semibold">The reason, for the author to read</legend>
        {Object.entries(REASONS).map(([reason, says]) => (
          <div key={reason} className="flex items-center gap-3">
            <input id={`${intent}-${reason}`} type="radio" name="reason" value={reason} required className="size-4" />
            <Label htmlFor={`${intent}-${reason}`}>{says === '' ? 'Something else' : says}</Label>
          </div>
        ))}
      </fieldset>
      <Textarea name="text" aria-label="More about the reason" maxLength={COURSE_LIMITS.reasonText} />
      <Button type="submit" name="intent" value={intent} variant="outline" pending={isBusy}>
        {intent === INTENT.REFUSE ? 'Refuse and send the reason' : 'Take down and send the reason'}
      </Button>
    </Form>
  );
}

function Report({ report, isBusy }: { report: ReportLine; isBusy: boolean }) {
  return (
    <li className="space-y-1 border-b py-3 text-sm">
      <p>
        {report.day}, version {report.version}, {report.exerciseId === null ? 'the whole course' : `exercise ${report.exerciseId}`}: {report.reason}
      </p>
      {report.text !== null && <p className="whitespace-pre-line break-words">{report.text}</p>}
      {report.answerTo !== null && <p className="text-muted-foreground">Account {report.answerTo} wants an answer.</p>}
      <Form method="post">
        <input type="hidden" name="reportId" value={report.id} />
        <Button type="submit" name="intent" value={INTENT.REPORT_DONE} variant="outline" size="sm" pending={isBusy}>
          Close the report
        </Button>
      </Form>
    </li>
  );
}

export default function SuperCourse({ loaderData: found, actionData }: Route.ComponentProps) {
  const { course, state, reports, title } = found;
  const isBusy = useNavigation().state !== 'idle';

  return (
    <div className="mx-auto max-w-3xl space-y-8 px-4 py-8">
      <div className="space-y-2">
        <Link to="/super/courses" className="text-sm text-muted-foreground underline underline-offset-4">
          Shared courses
        </Link>
        <h1 className="break-words text-2xl font-semibold tracking-tight">{title}</h1>
      </div>

      {actionData?.error != null && (
        <p role="alert" className="rounded-md bg-destructive/10 p-3 text-sm text-destructive">
          {actionData.error}
        </p>
      )}

      <Facts found={found} />

      {reports.length > 0 && (
        <section>
          <h2 className="border-b pb-2 text-sm font-semibold">Reports, {reports.length}</h2>
          <ul>
            {reports.map((report) => (
              <Report key={report.id} report={report} isBusy={isBusy} />
            ))}
          </ul>
        </section>
      )}

      {course !== null && <CourseText course={course} />}
      {course === null && <p className="text-sm text-muted-foreground">The author took it back. Its content is not on the server any more.</p>}

      {state === 'waiting' && (
        <section className="space-y-8 border-t border-foreground pt-6">
          <PublishForm found={found} isBusy={isBusy} />
          <ReasonForm found={found} isBusy={isBusy} intent={INTENT.REFUSE} />
        </section>
      )}
      {state === 'public' && (
        <section className="border-t border-foreground pt-6">
          <ReasonForm found={found} isBusy={isBusy} intent={INTENT.TAKE_DOWN} />
        </section>
      )}
    </div>
  );
}
