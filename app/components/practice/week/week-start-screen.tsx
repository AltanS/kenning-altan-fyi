/** What was hard in the last seven days, before the exercises for it. */
import { ArrowRight } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Navigate } from 'react-router';

import { Link } from '#app/components/link';
import { useLiveModel } from '#app/components/model/use-live-model';
import { Button } from '#app/components/ui/button';
import { cn } from '#app/lib/utils';
import type { LanguageContent } from '../content/language-content';
import { useLanguageContent } from '../content/use-language-content';
import type { LearnerSetup } from '../learner/learner-setup';
import { useLearner } from '../learner/use-learner';
import { ownCourseOf, setupForCourse } from '../own/own-courses';
import { ContentLoading } from '../ui/content-loading';
import { PageTitle } from '../ui/page-title';
import { FOCAL_PANEL } from '../ui/panel';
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
  const { count, minutes } = weekFacts(page);
  return (
    <>
      <PageTitle backTo="/practice" backLabel={t('talk:back')}>
        {t('week.title')}
      </PageTitle>
      <div className={cn(FOCAL_PANEL, 'mt-4')}>
        <p className="max-w-[60ch] text-lg leading-snug font-semibold">{t('week.body')}</p>
        <ol className="mt-5 grid gap-2.5">
          {topics.map(({ unit, misses }, index) => {
            const { explainIn } = setupForCourse(setup, ownCourseOf(own, unit));
            return (
              <li key={unit.id} className="flex items-start gap-3.5 rounded-xl border bg-surface-subtle p-4">
                <span className="grid size-8 shrink-0 place-items-center rounded-lg border border-target-border bg-target-subtle text-sm font-semibold text-target tabular-nums">
                  {index + 1}
                </span>
                <div className="min-w-0">
                  <p lang={explainIn} className="font-semibold">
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
          <Button asChild className="h-12 min-w-36 px-5 text-base max-sm:w-full">
            <Link to={WEEK_SESSION_PATH}>
              {t('week.start')}
              <ArrowRight aria-hidden="true" />
            </Link>
          </Button>
          <span className="text-sm text-muted-foreground tabular-nums">{t('week.facts', { count, minutes })}</span>
        </div>
      </div>
    </>
  );
}

function WeekIn({ content, setup }: { content: LanguageContent; setup: LearnerSetup }) {
  const page = useWeek(content, null);
  const model = useLiveModel();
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
    <div className="mx-auto w-full max-w-3xl">
      {setup === null ?
        <ContentLoading />
      : <WeekOf setup={setup} />}
    </div>
  );
}
