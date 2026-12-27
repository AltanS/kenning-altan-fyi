/** What was hard in the last seven days, before the exercises for it. */
import { useTranslation } from 'react-i18next';
import { Navigate } from 'react-router';

import { Link } from '#app/components/link';
import { Button } from '#app/components/ui/button';
import { cn } from '#app/lib/utils';
import type { LanguageContent } from '../content/language-content';
import { useLanguageContent } from '../content/use-language-content';
import type { LearnerSetup } from '../learner/learner-setup';
import { useLearner } from '../learner/use-learner';
import { ownCourseOf, setupForCourse } from '../own/own-courses';
import { titleFace } from '../own/title-face';
import { useTutorModel } from '../tutor/use-tutor-model';
import { ContentLoading } from '../ui/content-loading';
import { PageTitle } from '../ui/page-title';
import { WEEK_SESSION_PATH } from './paths';
import { useWeek } from './use-week';
import { weekFacts, type WeekPage } from './week-topics';
import { WeekText } from './week-text';

interface WeekStartProps {
  page: WeekPage;
  content: LanguageContent;
  setup: LearnerSetup;
  hasModel: boolean;
}

function WeekStart({ page, content, setup, hasModel }: WeekStartProps) {
  const { t } = useTranslation(['tutor', 'talk']);
  const { topics, week, own } = page;
  return (
    <>
      <PageTitle backTo="/practice" backLabel={t('talk:back')}>
        {t('week.title')}
      </PageTitle>
      <p className="mt-3 max-w-[60ch] text-[1.0625rem]">{t('week.body')}</p>
      <ol className="mt-5 border-t">
        {topics.map(({ unit, misses }, index) => {
          const { explainIn } = setupForCourse(setup, ownCourseOf(own, unit));
          return (
            <li key={unit.id} className="grid grid-cols-[1.75rem_1fr] border-b py-3.5">
              <span className="text-sm leading-6 text-muted-foreground tabular-nums">{index + 1}</span>
              <div className="min-w-0">
                <p lang={explainIn} className={cn('font-semibold', titleFace(unit.id))}>
                  {unit.title[explainIn]}
                </p>
                <p className="mt-0.5 text-sm text-muted-foreground">{t('week.missed', { count: misses })}</p>
              </div>
            </li>
          );
        })}
      </ol>
      {hasModel && <WeekText week={week} lang={content.lang} />}
      <div className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-2">
        <Button asChild className="h-11 min-w-36 px-4 max-sm:w-full">
          <Link to={WEEK_SESSION_PATH}>{t('week.start')}</Link>
        </Button>
        <span className="text-sm text-muted-foreground tabular-nums">{t('week.facts', weekFacts(page))}</span>
      </div>
    </>
  );
}

function WeekIn({ content, setup }: { content: LanguageContent; setup: LearnerSetup }) {
  const page = useWeek(content, null);
  const { model } = useTutorModel();
  if (page === undefined || model === undefined) return <ContentLoading />;
  // An old address, or a week without enough misses.
  if (page === null) return <Navigate to="/practice" replace />;
  return <WeekStart page={page} content={content} setup={setup} hasModel={model !== null} />;
}

function WeekOf({ setup }: { setup: LearnerSetup }) {
  const { content } = useLanguageContent(setup.lang);
  if (setup.lang === null) return <Navigate to="/practice" replace />;
  return content === null ? <ContentLoading /> : <WeekIn key={setup.lang} content={content} setup={setup} />;
}

export function WeekStartScreen() {
  const setup = useLearner();
  return (
    <div className="mx-auto w-full max-w-[42rem]">
      {setup === null ?
        <ContentLoading />
      : <WeekOf setup={setup} />}
    </div>
  );
}
