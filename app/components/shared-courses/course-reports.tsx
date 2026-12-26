/** What people reported about a course: in a list at the top, and once more under the exercise that it is about. */
import { Flag } from 'lucide-react';
import { Form } from 'react-router';

import { dayInWords } from '#app/lib/shared-courses/day-in-words';
import { INTENT, REPORT_WORDS } from '#app/lib/shared-courses/decision';
import type { ReportLine } from '#app/models/course-review.server';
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
    <div className="mt-3 border-t pt-3 text-sm">
      <p className="flex items-center gap-2 font-semibold">
        <Flag aria-hidden="true" className="size-4 shrink-0" />
        Reported {reports.length === 1 ? '1 time' : `${reports.length} times`}
      </p>
      {reports.map((report) => (
        <Says key={report.id} report={report} />
      ))}
      <Close reports={reports} isBusy={isBusy} />
    </div>
  );
}

/** `exerciseIds` are the exercises on this page. A report about another one can only be read and closed up here. */
export function ReportList({ reports, isBusy, exerciseIds }: ReportsProps & { exerciseIds: ReadonlySet<string> }) {
  return (
    <section className="mt-8 text-sm">
      <h3 className="mb-2 font-semibold">Reports, {reports.length}</h3>
      <ul className="border-t">
        {reports.map((report) => (
          <li key={report.id} className="border-b py-3">
            {report.exerciseId !== null && exerciseIds.has(report.exerciseId) ?
              <p className="wrap-anywhere">
                <ExerciseLink exerciseId={report.exerciseId}>Exercise {report.exerciseId}</ExerciseLink>
                <span className="text-muted-foreground">, {reportInWords(report)}</span>
              </p>
            : <>
                <p className="font-semibold">{report.exerciseId === null ? 'The whole course' : `Exercise ${report.exerciseId}, not in this version`}</p>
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
