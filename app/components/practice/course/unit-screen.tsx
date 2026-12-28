/** One unit: its rule card, the rule on the learner's own words, and the way into its exercises. */
import { useCallback } from 'react';
import { BookOpen, Check, MapPin, Play } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { Link } from '#app/components/link';
import { Button } from '#app/components/ui/button';
import { useLive, useStore } from '#app/lib/store/use-live';
import type { Unit } from '#app/lib/tutor/types';
import { cn } from '#app/lib/utils';
import { coursePackOf, type LanguageContent } from '../content/language-content';
import { useCourseArrival, useLanguageContent } from '../content/use-language-content';
import { setupFor, type LearnerSetup } from '../learner/learner-setup';
import { useLearner } from '../learner/use-learner';
import { practisePath, rulePath } from '../own/paths';
import { sectionPath } from '../plan/sections';
import { languageName } from '../text/language-name';
import { RuleTutor } from '../tutor/rule-tutor';
import { ContentLoading } from '../ui/content-loading';
import { PageTitle } from '../ui/page-title';
import { FOCAL_PANEL, Panel, PANEL, WIDE_PAGE } from '../ui/panel';
import { Pill } from '../ui/pill';
import { RuledLines } from '../ui/ruled';
import { CourseNotice } from './course-notice';
import { OwnWordsTable } from './own-words-table';
import { ownWordRows, type OwnWordRow } from './own-words';
import { RuleBody } from './rule-body';
import { langOfUnit } from './unit-lang';
import { useUnits } from './use-course';

const NO_ROWS: OwnWordRow[] = [];

/** The other rules of the course, so that the next one is one tap away. */
function UnitList({ unitId, content, setup }: { unitId: string; content: LanguageContent; setup: LearnerSetup }) {
  const { t, i18n } = useTranslation('course');
  const rows = useUnits(content, setup);
  if (rows === null) return null;
  return (
    <Panel title={t('heading', { language: languageName(content.lang, i18n.language) })}>
      <ol className="-mx-2 grid gap-0.5">
        {rows.map(({ unit, n, state }) => {
          const isOpen = unit.id === unitId;
          return (
            <li key={unit.id}>
              <Link
                to={rulePath(unit.id)}
                aria-current={isOpen ? 'page' : undefined}
                className={cn(
                  'flex min-h-11 items-center gap-2.5 rounded-lg border px-2.5 py-2 text-sm leading-snug outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50',
                  isOpen ?
                    'border-target bg-target-subtle font-semibold text-target'
                  : 'border-transparent hover:border-border hover:bg-surface-subtle',
                )}
              >
                <span className="w-5 shrink-0 text-right tabular-nums">{n}</span>
                <span lang={setup.explainIn} className="min-w-0 flex-1 wrap-anywhere">
                  {unit.title[setup.explainIn]}
                </span>
                {state === 'practising' && (
                  <>
                    <Check aria-hidden="true" className="size-4 shrink-0 text-success" />
                    <span className="sr-only">{t('stateDone')}</span>
                  </>
                )}
                {state === 'now' && (
                  <>
                    <MapPin aria-hidden="true" className="size-4 shrink-0 text-target" />
                    <span className="sr-only">{t('current')}</span>
                  </>
                )}
              </Link>
            </li>
          );
        })}
      </ol>
    </Panel>
  );
}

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
      <PageTitle backTo={sectionPath('grammar')} backLabel={t('backGrammar')}>
        {t('unit', { n })}
      </PageTitle>
      <div className="mt-4 grid grid-cols-[minmax(0,1fr)] items-start gap-6 lg:grid-cols-[minmax(0,1.45fr)_minmax(290px,0.85fr)]">
        <div className={FOCAL_PANEL}>
          <Pill tone="hint" icon={BookOpen} className="px-3 py-1 text-sm">
            {t('unitMetaTitle')}
          </Pill>
          <h3
            lang={setup.explainIn}
            className="mt-3 mb-5 text-2xl leading-tight font-bold tracking-tight text-balance wrap-anywhere"
          >
            {unit.title[setup.explainIn]}
          </h3>
          <RuleBody
            unit={unit}
            lang={content.lang}
            setup={setup}
            ownWords={<OwnWordsTable rows={rows} lang={content.lang} />}
          />
          <RuleTutor key={unit.id} unitId={unit.id} lang={content.lang} />
        </div>
        <aside className="grid grid-cols-[minmax(0,1fr)] gap-4">
          <div className={cn(PANEL, 'grid gap-2.5 sm:p-5')}>
            <Button asChild className="h-12 px-5 text-base">
              <Link to={practisePath(unit.id)}>
                <Play aria-hidden="true" />
                {t('practiseThis')}
              </Link>
            </Button>
            <Button asChild variant="outline" className="h-11 px-4">
              <Link to={sectionPath('grammar')}>{t('allUnits')}</Link>
            </Button>
          </div>
          <UnitList unitId={unit.id} content={content} setup={setup} />
        </aside>
      </div>
    </>
  );
}

function NoUnit() {
  const { t } = useTranslation('course');
  return (
    <div className={cn(FOCAL_PANEL, 'max-w-3xl')}>
      <h2 className="font-display text-[1.375rem] font-semibold tracking-tight">{t('notFoundTitle')}</h2>
      <p className="mt-2 text-muted-foreground">{t('notFoundBody')}</p>
      <Button asChild variant="outline" className="mt-5 h-11 px-4">
        <Link to={sectionPath('grammar')}>{t('allUnits')}</Link>
      </Button>
    </div>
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
    <div className={WIDE_PAGE}>
      {setup === null ?
        <RuledLines />
      : <UnitOf key={unitId} unitId={unitId} setup={setup} />}
    </div>
  );
}
