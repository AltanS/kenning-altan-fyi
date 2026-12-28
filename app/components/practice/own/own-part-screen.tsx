/** One part of an own course: its rule card and its exercises, and beside them its words and "Write this part again". */
import { useTranslation } from 'react-i18next';

import { Link } from '#app/components/link';
import { FOCAL_PANEL, PANEL, RAIL, SPLIT } from '#app/components/own-course/panel';
import { LangPill, Pill } from '#app/components/own-course/pill';
import { Words } from '#app/components/own-course/reader-blocks';
import { Button } from '#app/components/ui/button';
import type { OwnPart } from '#app/lib/own-course/format';
import type { ShelfCourse } from '#app/lib/own-course/shelf';
import { ownUnitId } from '#app/lib/own-course/to-unit';
import type { Unit } from '#app/lib/tutor/types';
import { cn } from '#app/lib/utils';
import { RuleBody } from '../course/rule-body';
import type { LearnerSetup } from '../learner/learner-setup';
import { useLearner } from '../learner/use-learner';
import { RuleTutor } from '../tutor/rule-tutor';
import { PageTitle } from '../ui/page-title';
import { RuledLines } from '../ui/ruled';
import { CourseIsNotHere, NoCourse } from './no-course';
import { isByOthers, setupForCourse } from './own-courses';
import { OwnExercises } from './own-exercises';
import { ownCoursePath, practisePath } from './paths';
import { RewriteRow } from './rewrite-row';
import { useOwnCourse } from './use-own-course';

interface PartPageProps {
  own: ShelfCourse;
  part: OwnPart;
  unit: Unit;
  /** Its place in the course, from 1. */
  n: number;
  setup: LearnerSetup;
}

function PartPage({ own, part, unit, n, setup }: PartPageProps) {
  const { t } = useTranslation(['own', 'course']);
  const { id, lang, level, explainIn, parts } = own.course;
  const isMine = !isByOthers(own);
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6">
      <header className={cn('p-5 sm:p-6', FOCAL_PANEL)}>
        <PageTitle backTo={ownCoursePath(id)} backLabel={t('course:backCourse')}>
          {t('partOf', { n, total: parts.length })}
        </PageTitle>
        <p lang={explainIn} className="mt-2 text-lg font-semibold break-words">
          {part.title}
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <LangPill lang={lang} />
          <Pill tone="neutral" className="text-foreground">
            {level}
          </Pill>
        </div>
        <div className="mt-5 flex flex-wrap gap-2">
          <Button asChild className="h-11 px-4 max-sm:flex-1">
            <Link to={practisePath(unit.id)}>{t('course:practiseThis')}</Link>
          </Button>
          <Button asChild variant="outline" className="h-11 px-4">
            <Link to={ownCoursePath(id)}>{t('allParts')}</Link>
          </Button>
        </div>
      </header>
      <div className={SPLIT}>
        <div>
          <div className={cn('p-5 sm:p-6', PANEL)}>
            <RuleBody unit={unit} lang={lang} setup={setupForCourse(setup, own)} />
            <RuleTutor key={unit.id} unitId={unit.id} lang={lang} />
          </div>
          <OwnExercises own={own} part={part} unit={unit} />
        </div>
        {(part.words.length > 0 || isMine) && (
          <div className={RAIL}>
            <Words className="mt-0" words={part.words} lang={lang} explainIn={explainIn} />
            {isMine && <RewriteRow course={own.course} partId={part.id} n={n} />}
          </div>
        )}
      </div>
    </div>
  );
}

export function OwnPartScreen({ courseId, partId }: { courseId: string; partId: string }) {
  const page = useOwnCourse(courseId);
  const setup = useLearner();
  if (page === null || setup === null) return <RuledLines />;
  const row = page.state === 'here' ? page.rows.find(({ unit }) => unit.id === ownUnitId(courseId, partId)) : undefined;
  const part = page.state === 'here' ? page.own.course.parts.find(({ id }) => id === partId) : undefined;
  return (
    <div className="mx-auto w-full max-w-5xl">
      {page.state !== 'here' && <CourseIsNotHere page={page} />}
      {page.state === 'here' && (row === undefined || part === undefined) && <NoCourse isUnreadable={false} />}
      {page.state === 'here' && row !== undefined && part !== undefined && (
        <PartPage key={partId} own={page.own} part={part} unit={row.unit} n={row.n} setup={setup} />
      )}
    </div>
  );
}
