/** The course as a table of contents. Nothing is locked: the plan has an order, the learner has the choice. */
import { Info } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { cn } from '#app/lib/utils';
import type { LanguageContent } from '../content/language-content';
import { useCourseArrival, useLanguageContent } from '../content/use-language-content';
import { useClockRepair } from '../learner/clock-repair';
import type { LearnerSetup } from '../learner/learner-setup';
import { useLearner } from '../learner/use-learner';
import { PickLanguage } from '../plan/pick-language';
import { languageName } from '../text/language-name';
import { ContentLoading } from '../ui/content-loading';
import { PageTitle } from '../ui/page-title';
import { FOCAL_PANEL, Panel, WIDE_PAGE } from '../ui/panel';
import { RuledLines } from '../ui/ruled';
import { checkClaim } from './check-claim';
import { CourseNotice } from './course-notice';
import type { UnitRow } from './unit-states';
import { UnitTile } from './unit-tile';
import { useUnits } from './use-course';

/** The units of one level after the other, in the order of the course. */
function byLevel(rows: readonly UnitRow[]): [level: string, rows: UnitRow[]][] {
  const levels = new Map<string, UnitRow[]>();
  for (const row of rows) levels.set(row.unit.level, [...(levels.get(row.unit.level) ?? []), row]);
  return [...levels];
}

function Units({ content, setup }: { content: LanguageContent; setup: LearnerSetup }) {
  const { t } = useTranslation('course');
  const { t: tPractice } = useTranslation('practice');
  const rows = useUnits(content, setup);
  if (rows === null) return <RuledLines />;
  return (
    <div className="mt-4 grid grid-cols-[minmax(0,1fr)] gap-6">
      <section className={FOCAL_PANEL}>
        <p className="max-w-[60ch] text-lg leading-snug font-semibold">{t('intro', { count: rows.length })}</p>
        <p className="mt-3 flex max-w-[70ch] items-start gap-2 text-sm text-muted-foreground">
          <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          <span className="min-w-0">{t(checkClaim(rows.map(({ unit }) => unit)))}</span>
        </p>
      </section>
      {byLevel(rows).map(([level, units]) => (
        <Panel
          key={level}
          title={t('level', { level })}
          badge={
            <span className="text-xs font-semibold text-muted-foreground tabular-nums">
              {tPractice('unitCount', { count: units.length })}
            </span>
          }
        >
          <ol className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {units.map((row) => (
              <UnitTile key={row.unit.id} row={row} lang={content.lang} explainIn={setup.explainIn} hasActions />
            ))}
          </ol>
        </Panel>
      ))}
    </div>
  );
}

function CourseOf({ setup }: { setup: LearnerSetup }) {
  const loaded = useLanguageContent(setup.lang);
  const { content, reload } = loaded;
  useCourseArrival(loaded);
  if (content === null) return <ContentLoading />;
  if (content.course.state === 'ready') return <Units content={content} setup={setup} />;
  return (
    <div className="mt-4">
      <CourseNotice content={content} onReload={reload} />
    </div>
  );
}

export function CourseScreen() {
  const { t, i18n } = useTranslation('course');
  useClockRepair();
  const setup = useLearner();
  if (setup === null) return <RuledLines />;
  const title =
    setup.lang === null ? t('metaTitle') : t('heading', { language: languageName(setup.lang, i18n.language) });
  return (
    <div className={WIDE_PAGE}>
      <PageTitle backTo="/practice" backLabel={t('back')}>
        {title}
      </PageTitle>
      {setup.lang === null ?
        <div className={cn(FOCAL_PANEL, 'mt-4 max-w-3xl')}>
          <PickLanguage setup={setup} />
        </div>
      : <CourseOf setup={setup} />}
    </div>
  );
}
