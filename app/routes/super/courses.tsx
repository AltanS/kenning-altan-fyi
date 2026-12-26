import type { Route } from './+types/courses';

import { Link } from '#app/components/link';
import { languageName } from '#app/lib/dictionary/languages';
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
  courseId: string;
  version: number;
  title: string;
  aside: string;
  children: React.ReactNode;
}

function Line({ courseId, version, title, aside, children }: LineProps) {
  return (
    <li className="border-b py-3">
      <div className="flex items-baseline justify-between gap-4">
        <Link to={`/super/courses/${courseId}?version=${version}`} className="min-w-0 break-words font-medium underline underline-offset-4">
          {title}
        </Link>
        <span className="shrink-0 text-xs text-muted-foreground">{aside}</span>
      </div>
      <p className="mt-1 break-words text-sm text-muted-foreground">{children}</p>
    </li>
  );
}

function Lines({ title, count, children }: { title: string; count: number; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="border-b pb-2 text-sm font-semibold">
        {title}, {count}
      </h2>
      {count === 0 && <p className="border-b py-3 text-sm text-muted-foreground">Nothing.</p>}
      <ul>{children}</ul>
    </section>
  );
}

function aboutCourse({ lang, level, explainIn, publicName }: ReviewLine): string {
  const by = publicName === null ? 'no name given' : `by ${publicName}`;
  return `${languageName(lang, 'en')}, ${level}, explained in ${languageName(explainIn, 'en')}, ${by}.`;
}

export default function SuperCourses({ loaderData }: Route.ComponentProps) {
  const { waiting, reports, published } = loaderData;
  const isPublic = (courseId: string) => published.some((line) => line.courseId === courseId);

  return (
    <div className="mx-auto max-w-3xl space-y-8 px-4 py-8">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Shared courses</h1>
        <p className="mt-1 text-sm text-muted-foreground">Nobody but the author sees a course before you make it public.</p>
      </div>

      <Lines title="Waiting for a yes" count={waiting.length}>
        {waiting.map((line) => (
          <Line key={`${line.courseId} ${line.version}`} {...line} aside={`since ${line.day}`}>
            {aboutCourse(line)} {isPublic(line.courseId) ? `Version ${line.version} of a public course.` : 'New course.'}
          </Line>
        ))}
      </Lines>

      <Lines title="Reports" count={reports.length}>
        {reports.map((report) => (
          <Line key={report.id} {...report} aside={report.exerciseId ?? 'whole course'}>
            {report.reason}
            {report.text !== null && `: ${report.text}`}
          </Line>
        ))}
      </Lines>

      <Lines title="Public" count={published.length}>
        {published.map((line) => (
          <Line key={line.courseId} {...line} aside={line.day}>
            {aboutCourse(line)}
          </Line>
        ))}
      </Lines>
    </div>
  );
}
