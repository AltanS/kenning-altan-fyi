/** One part of an own course: its rule card, its words, its exercises with their answers, and "Write this part again". */
import { useTranslation } from 'react-i18next';

import { Link } from '#app/components/link';
import { Words } from '#app/components/own-course/reader-blocks';
import { Button } from '#app/components/ui/button';
import type { OwnPart } from '#app/lib/own-course/format';
import type { ShelfCourse } from '#app/lib/own-course/shelf';
import { ownUnitId } from '#app/lib/own-course/to-unit';
import type { Unit } from '#app/lib/tutor/types';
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
  const { id, lang, explainIn, parts } = own.course;
  return (
    <>
      <PageTitle backTo={ownCoursePath(id)} backLabel={t('course:backCourse')}>
        {t('partOf', { n, total: parts.length })}
      </PageTitle>
      <p lang={explainIn} className="mt-3 mb-1.5 text-sm text-muted-foreground">
        {part.title}
      </p>
      <RuleBody unit={unit} lang={lang} setup={setupForCourse(setup, own)} />
      <RuleTutor key={unit.id} unitId={unit.id} lang={lang} />
      <div className="mt-8 flex flex-wrap gap-2">
        <Button asChild className="h-11 px-4 max-sm:flex-1">
          <Link to={practisePath(unit.id)}>{t('course:practiseThis')}</Link>
        </Button>
        <Button asChild variant="outline" className="h-11 px-4">
          <Link to={ownCoursePath(id)}>{t('allParts')}</Link>
        </Button>
      </div>
      <Words words={part.words} lang={lang} explainIn={explainIn} />
      <OwnExercises own={own} part={part} unit={unit} />
      {!isByOthers(own) && <RewriteRow course={own.course} partId={part.id} n={n} />}
    </>
  );
}

export function OwnPartScreen({ courseId, partId }: { courseId: string; partId: string }) {
  const page = useOwnCourse(courseId);
  const setup = useLearner();
  if (page === null || setup === null) return <RuledLines />;
  const row = page.state === 'here' ? page.rows.find(({ unit }) => unit.id === ownUnitId(courseId, partId)) : undefined;
  const part = page.state === 'here' ? page.own.course.parts.find(({ id }) => id === partId) : undefined;
  return (
    <div className="mx-auto w-full max-w-[42rem]">
      {page.state !== 'here' && <CourseIsNotHere page={page} />}
      {page.state === 'here' && (row === undefined || part === undefined) && <NoCourse isUnreadable={false} />}
      {page.state === 'here' && row !== undefined && part !== undefined && (
        <PartPage key={partId} own={page.own} part={part} unit={row.unit} n={row.n} setup={setup} />
      )}
    </div>
  );
}
