/** An own course: what it is about, who wrote it, its parts, its dialogue, and what can be done with it. */
import { Download } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { GeneratedMarker } from '#app/components/generated-marker';
import { late } from '#app/components/late';
import { Link } from '#app/components/link';
import { CourseClaimsPanel } from '#app/components/own-course/course-claims';
import { CoursePills } from '#app/components/own-course/course-pills';
import { FOCAL_PANEL, Panel, PANEL, RAIL, SPLIT } from '#app/components/own-course/panel';
import { Button } from '#app/components/ui/button';
import { asShared } from '#app/lib/own-course/copy';
import { toCourseFile } from '#app/lib/own-course/course-file';
import type { ShelfCourse } from '#app/lib/own-course/shelf';
import { courseCounts } from '#app/lib/shared-courses/course-facts';
import { sharedCoursePath } from '#app/lib/shared-courses/paths';
import { cn } from '#app/lib/utils';
import { currentUnit, type UnitRow } from '../course/unit-states';
import { sectionPath } from '../plan/sections';
import { ExplainText } from '../text/explain-text';
import { PageTitle } from '../ui/page-title';
import { CourseRow, ROW_BUTTON } from './course-row';
import { DeleteCourse } from './delete-course';
import { CourseIsNotHere } from './no-course';
import { isByOthers } from './own-courses';
import { DialogueCard, PartCard } from './part-card';
import { ownCoursePath, ownDialoguePath, practisePath, rulePath } from './paths';
import { ReportButton } from './report-exercise';
import { saveFile } from './save-file';
import { useOwnCourse } from './use-own-course';

/** It asks the server where the course stands, so it comes after the text of the page. */
const ShareRow = late(async () => (await import('#app/components/shared-courses/share-row')).ShareRow);

const HEADING = 'mb-3 text-sm font-semibold';

function Parts({ own: { course }, rows }: { own: ShelfCourse; rows: readonly UnitRow[] }) {
  const { t } = useTranslation('own');
  const { lang, explainIn, notHere } = course;
  return (
    <section>
      <h2 className={HEADING}>{t('parts')}</h2>
      <ol className="grid grid-cols-[minmax(0,1fr)] gap-3">
        {rows.map((row) => (
          <PartCard key={row.unit.id} row={row} lang={lang} explainIn={explainIn} />
        ))}
      </ol>
      {notHere !== '' && (
        <p lang={explainIn} className="mt-3 max-w-[60ch] text-sm text-muted-foreground">
          <ExplainText text={notHere} lang={lang} />
        </p>
      )}
    </section>
  );
}

function Talk({ own: { course } }: { own: ShelfCourse }) {
  const { t } = useTranslation(['own', 'practice']);
  const { dialogue } = course;
  if (dialogue === null) return null;
  return (
    <section>
      <h2 className={HEADING}>{t('practice:talkHeading')}</h2>
      <DialogueCard to={ownDialoguePath(course.id)} title={dialogue.title} explainIn={course.explainIn}>
        {t('dialogueBody', { count: dialogue.lines.length })}
      </DialogueCard>
    </section>
  );
}

function ThisCourse({ own }: { own: ShelfCourse }) {
  const { t } = useTranslation('own');
  const { course } = own;
  return (
    <>
      <Panel title={t('thisCourse')}>
        <div className="divide-y">
          {!isByOthers(own) && <ShareRow shelfCourse={own} />}
          <CourseRow icon={Download} title={t('file')} hint={t('fileHint')}>
            <Button type="button" variant="outline" className={ROW_BUTTON} onClick={() => saveFile(toCourseFile(course))}>
              {t('fileAction')}
            </Button>
          </CourseRow>
          <DeleteCourse own={own} />
        </div>
      </Panel>
      {isByOthers(own) && (
        <div className="px-1">
          <ReportButton course={asShared(course)} exercise={null} />
        </div>
      )}
    </>
  );
}

const LINK = 'inline-flex min-h-11 items-center text-sm underline underline-offset-4 hover:no-underline';

/** Without this line a learner finds one course twice, and an empty calendar in the one that was opened. */
function CopyNote({ original }: { original: string }) {
  const { t } = useTranslation('own');
  return (
    <div className={cn('px-4 pt-3 pb-1 text-sm', PANEL)}>
      <p className="max-w-[60ch]">{t('copyBody')}</p>
      <Link to={ownCoursePath(original)} className={LINK}>
        {t('copyOther')}
      </Link>
    </div>
  );
}

/** The part where the learner is, and the one filled button of the page. */
function GoOn({ row: { unit, n }, total }: { row: UnitRow; total: number }) {
  const { t } = useTranslation(['own', 'practice', 'course']);
  return (
    <div className="mt-5 flex flex-wrap items-center gap-x-3 gap-y-2">
      <Button asChild className="h-11 px-5 max-sm:flex-1">
        <Link to={practisePath(unit.id)}>{t('practice:start')}</Link>
      </Button>
      <Button asChild variant="outline" className="h-11 px-4 max-sm:flex-1">
        <Link to={rulePath(unit.id)}>{t('course:openRule')}</Link>
      </Button>
      <span className="text-sm text-muted-foreground tabular-nums max-sm:basis-full">{t('partOf', { n, total })}</span>
    </div>
  );
}

function CoursePage({ own, rows, original }: { own: ShelfCourse; rows: readonly UnitRow[]; original: string | null }) {
  const { t } = useTranslation(['course', 'own']);
  const { title, goal, lang, level, explainIn, rough } = own.course;
  const { parts, items } = courseCounts(own.course);
  const isMadeHere = own.origin.from === 'made' || own.origin.from === 'pasted';
  const current = currentUnit(rows);
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6">
      <header className={cn('p-5 sm:p-6', FOCAL_PANEL)}>
        <PageTitle backTo={sectionPath('talk')} backLabel={t('back')} writtenIn={explainIn}>
          {title}
        </PageTitle>
        <p lang={explainIn} className="mt-2 max-w-[60ch] text-[1.0625rem]">
          <ExplainText text={goal} lang={lang} />
        </p>
        <CoursePills className="mt-4" lang={lang} level={level} explainIn={explainIn} parts={parts} exercises={items}>
          <GeneratedMarker />
        </CoursePills>
        {current !== null && <GoOn row={current} total={rows.length} />}
      </header>
      <div className={SPLIT}>
        <div className="grid grid-cols-[minmax(0,1fr)] gap-6">
          {original !== null && <CopyNote original={original} />}
          <Parts own={own} rows={rows} />
          <Talk own={own} />
        </div>
        <div className={RAIL}>
          <CourseClaimsPanel course={own.course} isMadeHere={isMadeHere} readBy={isMadeHere ? null : undefined} rough={rough} />
          <ThisCourse own={own} />
          {/* A tap, and no question to the server from here: nobody is told which courses a learner opens. */}
          {isByOthers(own) && (
            <Link to={sharedCoursePath(asShared(own.course).id)} className={cn(LINK, 'px-1')}>
              {t('own:lookForNew')}
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}

export function OwnCourseScreen({ courseId }: { courseId: string }) {
  const page = useOwnCourse(courseId);
  return (
    <div className="mx-auto w-full max-w-5xl">
      {page?.state === 'here' ?
        <CoursePage own={page.own} rows={page.rows} original={page.original} />
      : <CourseIsNotHere page={page} />}
    </div>
  );
}
