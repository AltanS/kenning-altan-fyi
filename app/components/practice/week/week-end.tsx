/** After the lesson of the week: which rules went well, which ones not yet, and a short course on those. */
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';

import { Link } from '#app/components/link';
import { Button } from '#app/components/ui/button';
import type { Lang } from '#app/lib/lang';
import { reportError } from '#app/lib/report-error';
import { useStore } from '#app/lib/store/use-live';
import { cn } from '#app/lib/utils';
import type { LanguageContent } from '../content/language-content';
import type { LearnerSetup } from '../learner/learner-setup';
import { ownCourseOf, setupForCourse } from '../own/own-courses';
import { titleFace } from '../own/title-face';
import type { WrittenLine } from '../session/written-line';
import { useMakeCourse } from '../tutor/use-make-course';
import { Section } from '../ui/section';
import { weekResults, type TopicResult, type Week } from './week-topics';

interface ResultListProps {
  results: readonly TopicResult[];
  content: Pick<LanguageContent, 'own'>;
  setup: LearnerSetup;
}

function ResultList({ results, content, setup }: ResultListProps) {
  const { t } = useTranslation('tutor');
  return (
    <ul className="border-t">
      {results.map(({ unit, right, total }) => {
        const { explainIn } = setupForCourse(setup, ownCourseOf(content.own, unit));
        return (
          <li key={unit.id} className="flex items-baseline justify-between gap-4 border-b py-3.5">
            <span lang={explainIn} className={cn('min-w-0 font-semibold', titleFace(unit.id))}>
              {unit.title[explainIn]}
            </span>
            <span className="shrink-0 text-sm text-muted-foreground tabular-nums">
              {t('week.right', { n: right, total })}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

export interface WeekEndProps extends Omit<ResultListProps, 'results'> {
  week: Week;
  /** What was answered in this lesson. */
  lines: readonly WrittenLine[];
  lang: Lang;
}

export function WeekEnd({ week, lines, lang, content, setup }: WeekEndProps) {
  const { t } = useTranslation(['tutor', 'session']);
  const { kv } = useStore();
  const makeCourse = useMakeCourse();
  const headRef = useRef<HTMLHeadingElement>(null);
  const { better, still } = weekResults(week.topics, lines);
  const [first, ...others] = still;

  useEffect(() => {
    headRef.current?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    // The lesson is done, so the plan does not offer it once more this week.
    kv.set('weekLessonClosed', week.week).catch((cause: Error) => reportError(cause, { operation: 'close-week' }));
  }, [kv, week]);

  return (
    <div>
      <h2
        ref={headRef}
        tabIndex={-1}
        className="font-display text-[1.75rem] leading-tight font-semibold tracking-tight outline-none"
      >
        {t('week.endTitle')}
      </h2>
      {better.length > 0 && (
        <Section title={t('week.endBetter')}>
          <ResultList results={better} content={content} setup={setup} />
        </Section>
      )}
      {first !== undefined && (
        <Section title={t('week.endAgain')}>
          <ResultList results={still} content={content} setup={setup} />
          <div className="mt-3">
            <Button
              type="button"
              variant="outline"
              className="h-11 px-4"
              onClick={() =>
                makeCourse(
                  others.length === 0 ?
                    { kind: 'rule', lang, unitId: first.unit.id }
                  : { kind: 'week', lang, week: week.week },
                )
              }
            >
              {t('week.course')}
            </Button>
            <p className="mt-2 text-xs text-muted-foreground">{t('week.courseHint')}</p>
          </div>
        </Section>
      )}
      <Button asChild className="mt-8 h-11 px-4">
        <Link to="/practice">{t('session:toPractice')}</Link>
      </Button>
    </div>
  );
}
