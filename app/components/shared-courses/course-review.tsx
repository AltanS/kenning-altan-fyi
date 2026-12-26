/**
 * The page on which the owner decides about one shared course. Every text of the course stands on it, or somebody
 * would say yes to a text that nobody showed them. tests/unit/shared-courses/owner-page.test.ts holds it to that.
 */
import { useId, useState, type ReactNode } from 'react';

import { Switch } from '#app/components/ui/switch';
import type { OwnCourse, OwnItem } from '#app/lib/own-course/format';
import { withReported, type CourseNews } from '#app/lib/shared-courses/what-is-new';
import type { CourseUnderReview, ReportLine } from '#app/models/course-review.server';
import { ReadCourse } from '../own-course/course-reader';
import { exercisePlaces } from '../own-course/exercise-places';
import { ExplainText } from '../practice/text/explain-text';
import { CourseFacts } from './course-facts';
import { ReportList, ReportsAtExercise } from './course-reports';
import { CourseVerdict, type CourseVerdictProps } from './course-verdict';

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
  const below = ({ id }: OwnItem): ReactNode => {
    const about = reports.filter((report) => report.exerciseId === id);
    return about.length === 0 ? null : <ReportsAtExercise reports={about} isBusy={isBusy} />;
  };
  return (
    <>
      {news !== null && <NewsSwitch count={news.parts.length + news.exercises.length + (news.isDialogueNew ? 1 : 0)} isOn={isNewOnly} onChange={setIsNewOnly} />}
      {reports.length > 0 && <ReportList reports={reports} isBusy={isBusy} places={exercisePlaces(course.parts)} />}
      <ReadCourse course={course} only={isNewOnly && news !== null ? withReported(news, reports) : null} below={below} />
    </>
  );
}

export interface CourseReviewProps extends Pick<CourseVerdictProps, 'sending' | 'problem'> {
  found: CourseUnderReview;
}

export function CourseReview({ found, sending, problem }: CourseReviewProps) {
  const { course, news, reports, title } = found;
  const isBusy = sending !== null;
  return (
    <div className="mx-auto w-full max-w-3xl">
      <h2 className="text-[1.75rem] leading-tight font-semibold tracking-tight text-balance wrap-anywhere">{title}</h2>
      {course !== null && (
        <p lang={course.explainIn} className="mt-2 max-w-[60ch] text-[1.0625rem] wrap-anywhere">
          <ExplainText text={course.goal} lang={course.lang} />
        </p>
      )}
      <CourseFacts found={found} isBusy={isBusy} />
      {/* The key puts the switch back when the owner goes on to another version. */}
      {course !== null && <Reading key={`${found.courseId} ${found.version}`} course={course} news={news} reports={reports} isBusy={isBusy} />}
      {course === null && <p className="mt-8 text-sm text-muted-foreground">The author took it back. Its content is not on the server any more.</p>}
      <CourseVerdict found={found} sending={sending} problem={problem} />
    </div>
  );
}
