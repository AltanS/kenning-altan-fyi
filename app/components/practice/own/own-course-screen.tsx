/** An own course: what it is about, who wrote it, its parts, its dialogue, and what can be done with it. */
import { useTranslation } from 'react-i18next';

import { late } from '#app/components/late';
import { Link } from '#app/components/link';
import { CourseClaims } from '#app/components/own-course/course-claims';
import { CourseSize } from '#app/components/own-course/course-size';
import { PANEL } from '#app/components/own-course/panel';
import { Button } from '#app/components/ui/button';
import { asShared } from '#app/lib/own-course/copy';
import { toCourseFile } from '#app/lib/own-course/course-file';
import type { ShelfCourse } from '#app/lib/own-course/shelf';
import { courseCounts } from '#app/lib/shared-courses/course-facts';
import { sharedCoursePath } from '#app/lib/shared-courses/paths';
import { cn } from '#app/lib/utils';
import { UnitLine } from '../course/unit-line';
import type { UnitRow } from '../course/unit-states';
import { ExplainText } from '../text/explain-text';
import { PageTitle } from '../ui/page-title';
import { RowLink } from '../ui/row-link';
import { Section } from '../ui/section';
import { CourseRow, ROW_BUTTON } from './course-row';
import { DeleteCourse } from './delete-course';
import { CourseIsNotHere } from './no-course';
import { isByOthers } from './own-courses';
import { ownCoursePath, ownDialoguePath } from './paths';
import { ReportButton } from './report-exercise';
import { saveFile } from './save-file';
import { useOwnCourse } from './use-own-course';

/** It asks the server where the course stands, so it comes after the text of the page. */
const ShareRow = late(async () => (await import('#app/components/shared-courses/share-row')).ShareRow);

function Parts({ own: { course }, rows }: { own: ShelfCourse; rows: readonly UnitRow[] }) {
  const { t } = useTranslation('own');
  const { lang, explainIn, notHere } = course;
  return (
    <Section title={t('parts')}>
      <ol className="border-t">
        {rows.map((row) => (
          <UnitLine key={row.unit.id} row={row} lang={lang} explainIn={explainIn} />
        ))}
      </ol>
      {notHere !== '' && (
        <p lang={explainIn} className="mt-3 max-w-[60ch] text-sm text-muted-foreground">
          <ExplainText text={notHere} lang={lang} />
        </p>
      )}
    </Section>
  );
}

function Talk({ own: { course } }: { own: ShelfCourse }) {
  const { t } = useTranslation(['own', 'practice']);
  const { dialogue } = course;
  if (dialogue === null) return null;
  return (
    <Section title={t('practice:talkHeading')}>
      <RowLink to={ownDialoguePath(course.id)} title={<span lang={course.explainIn}>{dialogue.title}</span>}>
        {t('dialogueBody', { count: dialogue.lines.length })}
      </RowLink>
    </Section>
  );
}

function ThisCourse({ own }: { own: ShelfCourse }) {
  const { t } = useTranslation('own');
  const { course } = own;
  return (
    <Section title={t('thisCourse')} className="mt-10">
      <div className={cn('divide-y', PANEL)}>
        {!isByOthers(own) && <ShareRow shelfCourse={own} />}
        <CourseRow title={t('file')} hint={t('fileHint')}>
          <Button type="button" variant="outline" className={ROW_BUTTON} onClick={() => saveFile(toCourseFile(course))}>
            {t('fileAction')}
          </Button>
        </CourseRow>
        <DeleteCourse own={own} />
      </div>
      {isByOthers(own) && <ReportButton className="mt-3" course={asShared(course)} exercise={null} />}
    </Section>
  );
}

const LINK = 'inline-flex min-h-11 items-center text-sm underline underline-offset-4 hover:no-underline';

/** Without this line a learner finds one course twice, and an empty calendar in the one that was opened. */
function CopyNote({ original }: { original: string }) {
  const { t } = useTranslation('own');
  return (
    <div className={cn('mt-5 px-4 pt-3 pb-1 text-sm', PANEL)}>
      <p className="max-w-[60ch]">{t('copyBody')}</p>
      <Link to={ownCoursePath(original)} className={LINK}>
        {t('copyOther')}
      </Link>
    </div>
  );
}

function CoursePage({ own, rows, original }: { own: ShelfCourse; rows: readonly UnitRow[]; original: string | null }) {
  const { t } = useTranslation(['course', 'own']);
  const { title, goal, lang, level, explainIn, rough } = own.course;
  const { parts, items } = courseCounts(own.course);
  const isMadeHere = own.origin.from === 'made' || own.origin.from === 'pasted';
  return (
    <>
      <PageTitle backTo="/practice" backLabel={t('back')} writtenIn={explainIn}>
        {title}
      </PageTitle>
      <p lang={explainIn} className="mt-3 max-w-[60ch] text-[1.0625rem]">
        <ExplainText text={goal} lang={lang} />
      </p>
      <p className="mt-2 text-sm text-muted-foreground">
        <CourseSize lang={lang} level={level} explainIn={explainIn} parts={parts} exercises={items} />
      </p>
      <CourseClaims course={own.course} isMadeHere={isMadeHere} readBy={isMadeHere ? null : undefined} rough={rough} />
      {/* A tap, and no question to the server from here: nobody is told which courses a learner opens. */}
      {isByOthers(own) && (
        <Link to={sharedCoursePath(asShared(own.course).id)} className={LINK}>
          {t('own:lookForNew')}
        </Link>
      )}
      {original !== null && <CopyNote original={original} />}
      <Parts own={own} rows={rows} />
      <Talk own={own} />
      <ThisCourse own={own} />
    </>
  );
}

export function OwnCourseScreen({ courseId }: { courseId: string }) {
  const page = useOwnCourse(courseId);
  return (
    <div className="mx-auto w-full max-w-[42rem]">
      {page?.state === 'here' ?
        <CoursePage own={page.own} rows={page.rows} original={page.original} />
      : <CourseIsNotHere page={page} />}
    </div>
  );
}
