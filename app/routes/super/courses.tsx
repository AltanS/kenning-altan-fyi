import type { Route } from './+types/courses';
import type { ReactNode } from 'react';

import { Link } from '#app/components/link';
import { exerciseAnchor } from '#app/components/own-course/course-reader';
import { reportInWords } from '#app/components/shared-courses/course-reports';
import { languageName } from '#app/lib/dictionary/languages';
import { dayInWords } from '#app/lib/shared-courses/day-in-words';
import { requireSuperadmin } from '#app/middleware/auth';
import { readReview, type ReviewLine } from '#app/models/course-review.server';
import { getRawDb } from '#drizzle/db';

export const handle = {
  title: 'Shared courses',
};

// =============================================================================
// The door to the community: what waits, what was reported, what is public
// =============================================================================
// The decisions are on the page of one course, `courses.$id.tsx`, because
// nobody should say yes to a line in a list. The loader asks for the superadmin
// itself, beside the `_super` layout.
//
// ENGLISH INLINE, LIKE EVERY OTHER `/super/` SCREEN.
// =============================================================================

export async function loader({ request }: Route.LoaderArgs) {
  await requireSuperadmin(request);
  return readReview(getRawDb());
}

interface LineProps {
  to: string;
  title: string;
  aside: string;
  children: ReactNode;
}

/** One ruled row. The whole of it leads to the course. */
function Line({ to, title, aside, children }: LineProps) {
  return (
    <li className="relative border-b py-3.5">
      <div className="flex items-baseline justify-between gap-4">
        <Link to={to} className="min-w-0 font-semibold underline underline-offset-4 wrap-anywhere after:absolute after:inset-0 hover:no-underline">
          {title}
        </Link>
        <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{aside}</span>
      </div>
      <p className="mt-0.5 text-sm text-muted-foreground wrap-anywhere">{children}</p>
    </li>
  );
}

interface LinesProps {
  title: string;
  count: number;
  /** What stands there when there is nothing. */
  none: string;
  children: ReactNode;
}

function Lines({ title, count, none, children }: LinesProps) {
  return (
    <section className="mt-8 first:mt-1">
      <h2 className="mb-2 text-sm font-semibold">
        {title}, {count}
      </h2>
      {count === 0 && <p className="border-y py-3.5 text-sm text-muted-foreground">{none}</p>}
      {count > 0 && <ul className="border-t">{children}</ul>}
    </section>
  );
}

function pathOf({ courseId, version }: Pick<ReviewLine, 'courseId' | 'version'>): string {
  return `/super/courses/${courseId}?version=${version}`;
}

export default function SuperCourses({ loaderData }: Route.ComponentProps) {
  const { waiting, reports, published } = loaderData;
  const isPublic = (courseId: string) => published.some((line) => line.courseId === courseId);

  return (
    <div className="mx-auto w-full max-w-3xl">
      <Lines title="Waiting for a yes" count={waiting.length} none="Nothing is waiting.">
        {waiting.map((line) => (
          <Line key={pathOf(line)} to={pathOf(line)} title={line.title} aside={`since ${dayInWords(line.day)}`}>
            {languageName(line.lang, 'en')}, {line.level}, explained in {languageName(line.explainIn, 'en')}.{' '}
            {isPublic(line.courseId) ? `Version ${line.version} of a public course.` : 'New course.'}
            {line.changedDay !== null && ` Changed ${dayInWords(line.changedDay)}, after it was sent.`}
          </Line>
        ))}
      </Lines>

      <Lines title="Reports" count={reports.length} none="Nothing was reported.">
        {reports.map((report) => (
          <Line
            key={report.id}
            to={report.exerciseId === null ? pathOf(report) : `${pathOf(report)}#${exerciseAnchor(report.exerciseId)}`}
            title={report.title}
            aside={report.exerciseId ?? 'whole course'}
          >
            {reportInWords(report)}
          </Line>
        ))}
      </Lines>

      <Lines title="Public" count={published.length} none="Nothing is public yet.">
        {published.map((line) => (
          <Line key={line.courseId} to={pathOf(line)} title={line.title} aside={dayInWords(line.day)}>
            {languageName(line.lang, 'en')}, {line.level}, {line.publicName === null ? 'no name given' : `by ${line.publicName}`}
          </Line>
        ))}
      </Lines>
    </div>
  );
}
