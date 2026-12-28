/** What the owner knows about a shared course before the first line of it. */
import type { ReactNode } from 'react';
import { Form } from 'react-router';

import { languageName } from '#app/lib/dictionary/languages';
import { OWN_COURSE_BYTES, type OwnCourse } from '#app/lib/own-course/format';
import type { CourseState } from '#app/lib/shared-courses/contract';
import { dayInWords } from '#app/lib/shared-courses/day-in-words';
import { INTENT, MAY_OBJECT } from '#app/lib/shared-courses/decision';
import { cn } from '#app/lib/utils';
import type { AuthorRecord, CourseUnderReview } from '#app/models/course-review.server';
import { exercisePlaces, type ExercisePlaces } from '../own-course/exercise-places';
import { inPlace } from '../own-course/in-place';
import { PANEL } from '../own-course/panel';
import { ExplainText } from '../practice/text/explain-text';
import { TextButton } from '../practice/ui/text-link';
import { ExerciseLink } from './exercise-link';
import { plainWriter } from './writer-words';

function Fact({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div className="grid min-h-11 grid-cols-[6.5rem_1fr] items-baseline gap-x-3 px-4 py-3 text-sm">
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

/** The server cannot know any of it, so the page says that it is the file that says so. */
const HOW_WORDS = {
  run: 'Made in the app',
  paste: 'Pasted from a chat',
  file: 'Opened from a file',
} as const satisfies Record<OwnCourse['madeBy']['how'], string>;

const CHECK_WORDS = {
  code: 'code read every exercise',
  solved: 'a second model solved them',
  'wrong-answers': 'a model read the wrong answers',
  read: 'a model read every other sentence',
} as const satisfies Record<OwnCourse['checked']['checks'][number], string>;

function Origin({ course: { madeBy, checked, from } }: { course: OwnCourse }) {
  return (
    <>
      <Fact name="Models">
        The file says: {plainWriter(madeBy.advanced)}, {madeBy.fast === null ? 'no second model' : plainWriter(madeBy.fast)}.
        <span className="block text-muted-foreground">
          {HOW_WORDS[madeBy.how]}, {dayInWords(madeBy.day)}, prompt {madeBy.promptVersion}.
        </span>
      </Fact>
      <Fact name="Checks">
        The file says: {checked.checks.length === 0 ? 'nothing was checked' : checked.checks.map((check) => CHECK_WORDS[check]).join(', ')}.
        <span className="block text-muted-foreground">
          {checked.solvedBlind} solved without the answers, {checked.changed} changed, {checked.dropped} left out, {checked.keptAgainst} kept against the
          second model.{checked.unfinished.length > 0 && ` The second look did not finish in: ${checked.unfinished.join(', ')}.`}
        </span>
      </Fact>
      {from !== null && (
        <Fact name="Copy of">
          Course {from.id}, version {from.version}
        </Fact>
      )}
    </>
  );
}

function FactsOfFile({ course, publicName }: { course: OwnCourse; publicName: string | null }) {
  const { lang, level, explainIn, name, assumes, tags, notHere } = course;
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
      {notHere !== '' && (
        <Fact name="Not in it">
          <span lang={explainIn}>
            <ExplainText text={notHere} lang={lang} />
          </span>
        </Fact>
      )}
      {tags.length > 0 && <Fact name="Search words">{tags.join(', ')}</Fact>}
      <Origin course={course} />
    </>
  );
}

interface RoughWordsProps {
  found: CourseUnderReview;
  course: OwnCourse;
  isBusy: boolean;
}

/** The owner can mark a course that waits or is public, unless its author has said it. The file stays as it is. */
function RoughWords({ found: { rough, state, version }, course, isBusy }: RoughWordsProps) {
  return (
    <Fact name="Rough words">
      {rough ? 'Marked "Has rough words" for learners.' : 'Not marked.'} The author says that it has {course.rough ? 'some' : 'none'}.
      {!course.rough && (state === 'waiting' || state === 'public') && (
        <Form method="post" preventScrollReset>
          <input type="hidden" name="version" value={version} />
          <input type="hidden" name="rough" value={rough ? 'no' : 'yes'} />
          <TextButton type="submit" name="intent" value={INTENT.ROUGH} disabled={isBusy}>
            {rough ? 'Take the mark off' : 'Mark it: has rough words'}
          </TextButton>
        </Form>
      )}
    </Fact>
  );
}

function Check({ check, bytes, places }: { check: NonNullable<CourseUnderReview['check']>; bytes: number; places: ExercisePlaces }) {
  return (
    <Fact name="Server">
      The server read it again: {check.total - check.faults.length} of {check.total} exercises pass, {Math.ceil(bytes / 1000)} of{' '}
      {OWN_COURSE_BYTES / 1000} KB.
      {check.faults.map(({ at, says }) => (
        <span key={at} className="block">
          <ExerciseLink exerciseId={at}>{places.get(at)}</ExerciseLink> {says}
        </span>
      ))}
    </Fact>
  );
}

function recordInWords({ public: published, refused, takenDown, accountSince }: AuthorRecord): string {
  const down = takenDown === 0 ? '' : `, ${takenDown} taken down`;
  return `${published} public, ${refused} refused${down}, account since ${dayInWords(accountSince)}`;
}

export function CourseFacts({ found, isBusy }: { found: CourseUnderReview; isBusy: boolean }) {
  const { course, publicName, version, state, day, changedDay, publicVersion, check, bytes, author, reason, licence } = found;
  return (
    <dl className={cn('mt-4 divide-y', PANEL)}>
      {course !== null && <FactsOfFile course={course} publicName={publicName} />}
      <Fact name="Version">
        {version}, {STATE_WORDS[state]} since {dayInWords(day)}
        {publicVersion !== null && `. Others see version ${publicVersion}.`}
        {changedDay !== null && <span className="block">The author changed it on {dayInWords(changedDay)}, after it was sent.</span>}
      </Fact>
      {reason !== null && (
        <Fact name="Reason">
          {reason}
          <span className="block text-muted-foreground">{MAY_OBJECT}</span>
        </Fact>
      )}
      {course !== null && <RoughWords found={found} course={course} isBusy={isBusy} />}
      {course !== null && check !== null && <Check check={check} bytes={bytes} places={exercisePlaces(course.parts)} />}
      <Fact name="Author">{recordInWords(author)}</Fact>
      <Fact name="Licence">{licence}</Fact>
    </dl>
  );
}
