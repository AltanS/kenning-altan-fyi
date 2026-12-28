/** One unit: its rule card, the rule on the learner's own words, and the way into its exercises. */
import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';

import { Link } from '#app/components/link';
import { Button } from '#app/components/ui/button';
import { useLive, useStore } from '#app/lib/store/use-live';
import type { Unit } from '#app/lib/tutor/types';
import { coursePackOf, type LanguageContent } from '../content/language-content';
import { useCourseArrival, useLanguageContent } from '../content/use-language-content';
import { setupFor, type LearnerSetup } from '../learner/learner-setup';
import { useLearner } from '../learner/use-learner';
import { RuleTutor } from '../tutor/rule-tutor';
import { ContentLoading } from '../ui/content-loading';
import { PageTitle } from '../ui/page-title';
import { RuledLines } from '../ui/ruled';
import { CourseNotice } from './course-notice';
import { OwnWordsTable } from './own-words-table';
import { ownWordRows, type OwnWordRow } from './own-words';
import { RuleBody } from './rule-body';
import { langOfUnit } from './unit-lang';

const NO_ROWS: OwnWordRow[] = [];

function RuleCard({
  unit,
  n,
  content,
  setup,
}: {
  unit: Unit;
  n: number;
  content: LanguageContent;
  setup: LearnerSetup;
}) {
  const { t } = useTranslation('course');
  const store = useStore();
  const { glossLang } = setup;
  const query = useCallback(
    async () => ownWordRows({ unit, rows: await store.rows.items.list(), content, setup: { glossLang } }),
    [store, unit, content, glossLang],
  );
  const rows = useLive(query, NO_ROWS);
  return (
    <>
      <PageTitle backTo="/practice/course" backLabel={t('backCourse')}>
        {t('unit', { n })}
      </PageTitle>
      <p lang={setup.explainIn} className="mt-2 mb-4 text-muted-foreground">
        {unit.title[setup.explainIn]}
      </p>
      <RuleBody
        unit={unit}
        lang={content.lang}
        setup={setup}
        ownWords={<OwnWordsTable rows={rows} lang={content.lang} />}
      />
      <RuleTutor key={unit.id} unitId={unit.id} lang={content.lang} />
      <div className="mt-8 flex flex-wrap gap-2">
        <Button asChild className="h-11 px-4 max-sm:flex-1">
          <Link to={`/practice/session?unit=${unit.id}`}>{t('practiseThis')}</Link>
        </Button>
        <Button asChild variant="outline" className="h-11 px-4 max-sm:flex-1">
          <Link to="/practice/course">{t('allUnits')}</Link>
        </Button>
      </div>
    </>
  );
}

function NoUnit() {
  const { t } = useTranslation('course');
  return (
    <>
      <h2 className="font-display text-[1.375rem] font-semibold tracking-tight">{t('notFoundTitle')}</h2>
      <p className="mt-2 text-muted-foreground">{t('notFoundBody')}</p>
      <Button asChild variant="outline" className="mt-5 h-11 px-4">
        <Link to="/practice/course">{t('allUnits')}</Link>
      </Button>
    </>
  );
}

function UnitOf({ unitId, setup }: { unitId: string; setup: LearnerSetup }) {
  const lang = langOfUnit(unitId);
  const loaded = useLanguageContent(lang);
  const { content, reload } = loaded;
  useCourseArrival(loaded);
  if (lang === null) return <NoUnit />;
  if (content === null) return <ContentLoading />;
  if (content.course.state !== 'ready') return <CourseNotice content={content} onReload={reload} />;
  const units = coursePackOf(content)?.units ?? [];
  const index = units.findIndex((unit) => unit.id === unitId);
  const unit = units[index];
  if (unit === undefined) return <NoUnit />;
  return <RuleCard unit={unit} n={index + 1} content={content} setup={setupFor(setup, lang)} />;
}

export function UnitScreen({ unitId }: { unitId: string }) {
  const setup = useLearner();
  return (
    <div className="mx-auto w-full max-w-[42rem]">
      {setup === null ?
        <RuledLines />
      : <UnitOf key={unitId} unitId={unitId} setup={setup} />}
    </div>
  );
}
