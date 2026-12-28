/** What people reported about a course: in a list at the top, and once more under the exercise that it is about. */
import { Flag } from 'lucide-react';
import { Form } from 'react-router';

import { dayInWords } from '#app/lib/shared-courses/day-in-words';
import { INTENT, REPORT_WORDS } from '#app/lib/shared-courses/decision';
import { cn } from '#app/lib/utils';
import type { ReportLine } from '#app/models/course-review.server';
import type { ExercisePlaces } from '../own-course/exercise-places';
import { PANEL } from '../own-course/panel';
import { BOX, INK } from '../own-course/tones';
import { TextButton } from '../practice/ui/text-link';
import { ExerciseLink } from './exercise-link';

export function reportInWords({ reason, text }: Pick<ReportLine, 'reason' | 'text'>): string {
  return text === null ? REPORT_WORDS[reason] : `${REPORT_WORDS[reason]}: ${text}`;
}

function Says({ report }: { report: ReportLine }) {
  return (
    <>
      <p className="mt-1 whitespace-pre-line wrap-anywhere">{reportInWords(report)}</p>
      <p className="text-xs text-muted-foreground">
        {dayInWords(report.day)}, version {report.version}
        {report.answerTo !== null && `. Account ${report.answerTo} wants an answer.`}
      </p>
    </>
  );
}

function Close({ reports, isBusy }: { reports: readonly ReportLine[]; isBusy: boolean }) {
  return (
    <Form method="post" preventScrollReset>
      {reports.map(({ id }) => (
        <input key={id} type="hidden" name="reportId" value={id} />
      ))}
      <TextButton type="submit" name="intent" value={INTENT.REPORT_DONE} disabled={isBusy}>
        {reports.length === 1 ? 'Close the report, all is well' : `Close these ${reports.length} reports, all is well`}
      </TextButton>
    </Form>
  );
}

export interface ReportsProps {
  /** Never empty. */
  reports: readonly ReportLine[];
  isBusy: boolean;
}

export function ReportsAtExercise({ reports, isBusy }: ReportsProps) {
  return (
    <div className={cn('mt-3 rounded-lg px-3 pt-3 pb-1 text-sm', BOX.miss)}>
      <p className="flex items-center gap-2 font-semibold">
        <Flag aria-hidden="true" className={cn('size-4 shrink-0', INK.miss)} />
        Reported {reports.length === 1 ? '1 time' : `${reports.length} times`}
      </p>
      {reports.map((report) => (
        <Says key={report.id} report={report} />
      ))}
      <Close reports={reports} isBusy={isBusy} />
    </div>
  );
}

/** What a report is about, for somebody who reads the places on the page and the ids in the database. */
function subjectOf({ exerciseId, place }: { exerciseId: string | null; place: string | undefined }): string {
  if (exerciseId === null) return 'The whole course';
  return place === undefined ? `Exercise ${exerciseId}, not in this version` : `Exercise ${place} (${exerciseId})`;
}

/** `places` are the exercises on this page. A report about another one can only be read and closed up here. */
export function ReportList({ reports, isBusy, places }: ReportsProps & { places: ExercisePlaces }) {
  return (
    <section className="mt-8 text-sm">
      <h3 className="mb-2 font-semibold">Reports, {reports.length}</h3>
      <ul className={cn('divide-y', PANEL)}>
        {reports.map((report) => (
          <li key={report.id} className="px-4 py-3">
            {report.exerciseId !== null && places.has(report.exerciseId) ?
              <p className="wrap-anywhere">
                <ExerciseLink exerciseId={report.exerciseId}>{subjectOf({ exerciseId: report.exerciseId, place: places.get(report.exerciseId) })}</ExerciseLink>
                <span className="text-muted-foreground">, {reportInWords(report)}</span>
              </p>
            : <>
                <p className="font-semibold">{subjectOf({ exerciseId: report.exerciseId, place: undefined })}</p>
                <Says report={report} />
                <Close reports={[report]} isBusy={isBusy} />
              </>
            }
          </li>
        ))}
      </ul>
    </section>
  );
}
