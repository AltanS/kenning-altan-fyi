/** What the owner knows about a shared course before the first line of it. */
import type { ReactNode } from 'react';

import { languageName } from '#app/lib/dictionary/languages';
import { OWN_COURSE_BYTES, type OwnCourse } from '#app/lib/own-course/format';
import type { CourseState } from '#app/lib/shared-courses/contract';
import { dayInWords } from '#app/lib/shared-courses/day-in-words';
import { MAY_OBJECT } from '#app/lib/shared-courses/decision';
import type { AuthorRecord, CourseUnderReview } from '#app/models/course-review.server';
import { inPlace } from '../own-course/in-place';
import { ExplainText } from '../practice/text/explain-text';
import { ExerciseLink } from './exercise-link';

function Fact({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div className="grid min-h-11 grid-cols-[6.5rem_1fr] items-baseline gap-x-3 border-b py-3 text-sm">
      <dt className="text-muted-foreground">{name}</dt>
      <dd className="min-w-0 wrap-anywhere">{children}</dd>
    </div>
  );
}

const STATE_WORDS = {
  waiting: 'waiting',
  public: 'public',
  refused: 'refused',
  withdrawn: 'taken back by the author',
  'taken-down': 'taken down',
  replaced: 'replaced by a newer version',
} as const satisfies Record<CourseState, string>;

function FactsOfFile({ course, publicName }: { course: OwnCourse; publicName: string | null }) {
  const { lang, level, explainIn, name, assumes, madeBy, checked } = course;
  return (
    <>
      <Fact name="Course">
        {languageName(lang, 'en')}, {level}, explained in {languageName(explainIn, 'en')}, {publicName === null ? 'no name given' : `by ${publicName}`}
      </Fact>
      <Fact name="Grammar">{name}</Fact>
      {assumes.length > 0 && (
        <Fact name="Known before">
          <ul lang={explainIn}>
            {inPlace(assumes).map(({ at, entry }) => (
              <li key={at}>
                <ExplainText text={entry} lang={lang} />
              </li>
            ))}
          </ul>
        </Fact>
      )}
      <Fact name="Models">
        {madeBy.advanced}, {madeBy.fast ?? 'no second model'}
        <span className="block text-muted-foreground">
          {dayInWords(madeBy.day)}, prompt {madeBy.promptVersion}. The file says: {checked.solvedBlind} solved without the answers, {checked.changed}{' '}
          changed, {checked.dropped} left out.
        </span>
      </Fact>
    </>
  );
}

function Check({ check, bytes }: { check: NonNullable<CourseUnderReview['check']>; bytes: number }) {
  return (
    <Fact name="Server">
      The server read it again: {check.total - check.faults.length} of {check.total} exercises pass, {Math.ceil(bytes / 1000)} of{' '}
      {OWN_COURSE_BYTES / 1000} KB.
      {check.faults.map(({ at, says }) => (
        <span key={at} className="block">
          <ExerciseLink exerciseId={at}>{at}</ExerciseLink> {says}
        </span>
      ))}
    </Fact>
  );
}

function recordInWords({ public: published, refused, takenDown, accountSince }: AuthorRecord): string {
  const down = takenDown === 0 ? '' : `, ${takenDown} taken down`;
  return `${published} public, ${refused} refused${down}, account since ${dayInWords(accountSince)}`;
}

export function CourseFacts({ found }: { found: CourseUnderReview }) {
  const { course, publicName, version, state, day, publicVersion, check, bytes, author, reason, licence } = found;
  return (
    <dl className="mt-4 border-t">
      {course !== null && <FactsOfFile course={course} publicName={publicName} />}
      <Fact name="Version">
        {version}, {STATE_WORDS[state]} since {dayInWords(day)}
        {publicVersion !== null && `. Others see version ${publicVersion}.`}
      </Fact>
      {reason !== null && (
        <Fact name="Reason">
          {reason}
          <span className="block text-muted-foreground">{MAY_OBJECT}</span>
        </Fact>
      )}
      {check !== null && <Check check={check} bytes={bytes} />}
      <Fact name="Author">{recordInWords(author)}</Fact>
      <Fact name="Licence">{licence}</Fact>
    </dl>
  );
}
