/** The course as a table of contents. Nothing is locked: the plan has an order, the learner has the choice. */
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';

import { Link } from '#app/components/link';
import { Button } from '#app/components/ui/button';
import { plain, type Lang } from '#app/lib/lang';
import { cn } from '#app/lib/utils';
import type { LanguageContent } from '../content/language-content';
import { useCourseArrival, useLanguageContent } from '../content/use-language-content';
import { useClockRepair } from '../learner/clock-repair';
import type { LearnerSetup } from '../learner/learner-setup';
import { useLearner } from '../learner/use-learner';
import { LanguageSelect } from '../plan/language-select';
import { PickLanguage } from '../plan/pick-language';
import { languageName } from '../text/language-name';
import { ContentLoading } from '../ui/content-loading';
import { PageTitle } from '../ui/page-title';
import { RuledLines } from '../ui/ruled';
import { checkClaim } from './check-claim';
import { CourseNotice } from './course-notice';
import type { UnitRow } from './unit-states';
import { useUnits } from './use-course';

function stateText({ state, n }: UnitRow, t: TFunction<'course'>): string {
  if (state === 'practising') return t('stateDone');
  if (state === 'now') return t('stateNow');
  if (state === 'start') return t('stateStart');
  return state === 'next' ? t('stateLater', { n: n - 1 }) : '';
}

function UnitLine({ row, lang, explainIn }: { row: UnitRow; lang: Lang; explainIn: LearnerSetup['explainIn'] }) {
  const { t } = useTranslation('course');
  const { t: tPractice } = useTranslation('practice');
  const { unit, n, state } = row;
  const [example] = unit.rule.examples;
  const isCurrent = state === 'now' || state === 'start';
  const isLater = state === 'later' || state === 'next';
  return (
    <li
      className={cn(
        'relative grid grid-cols-[2rem_1fr_auto] items-baseline gap-x-2 border-b py-3.5',
        isCurrent && '-mt-px border-y border-y-brand-ink py-4',
      )}
    >
      <span aria-hidden="true" className="text-sm text-muted-foreground tabular-nums">
        {n}
      </span>
      <Link
        to={`/practice/course/${unit.id}`}
        className={cn(
          'min-w-0 font-semibold underline underline-offset-4 hover:no-underline',
          !isCurrent && 'after:absolute after:inset-0',
          isLater && 'text-muted-foreground',
        )}
      >
        {unit.title[explainIn]}
      </Link>
      <span className="text-xs text-muted-foreground">{stateText(row, t)}</span>
      {example !== undefined && (
        <span
          lang={lang}
          className={cn('col-start-2 col-end-4 mt-0.5 text-[0.9375rem]', !isCurrent && 'text-muted-foreground')}
        >
          {plain(example.target)}
        </span>
      )}
      {isCurrent && (
        <span className="col-start-2 col-end-4 mt-3 flex flex-wrap gap-2">
          <Button asChild className="h-11 px-4">
            <Link to={`/practice/session?unit=${unit.id}`}>{tPractice('start')}</Link>
          </Button>
          <Button asChild variant="outline" className="h-11 px-4">
            <Link to={`/practice/course/${unit.id}`}>{t('openRule')}</Link>
          </Button>
        </span>
      )}
    </li>
  );
}

function Units({ content, setup }: { content: LanguageContent; setup: LearnerSetup }) {
  const { t } = useTranslation('course');
  const rows = useUnits(content, setup);
  if (rows === null) return <RuledLines />;
  return (
    <>
      <p className="mt-4 max-w-[60ch] text-muted-foreground">{t('intro', { count: rows.length })}</p>
      <p className="mt-3 max-w-[60ch] text-sm">{t(checkClaim(rows.map(({ unit }) => unit)))}</p>
      <ol className="mt-6 border-t">
        {rows.map((row) => (
          <UnitLine key={row.unit.id} row={row} lang={content.lang} explainIn={setup.explainIn} />
        ))}
      </ol>
    </>
  );
}

function CourseOf({ setup }: { setup: LearnerSetup }) {
  const loaded = useLanguageContent(setup.lang);
  const { content, reload } = loaded;
  useCourseArrival(loaded);
  if (content === null) return <ContentLoading />;
  if (content.course.state === 'ready') return <Units content={content} setup={setup} />;
  return (
    <div className="mt-6">
      <CourseNotice content={content} onReload={reload} />
    </div>
  );
}

export function CourseScreen() {
  const { t, i18n } = useTranslation('course');
  const { t: tPractice } = useTranslation('practice');
  useClockRepair();
  const setup = useLearner();
  if (setup === null) return <RuledLines />;
  const title =
    setup.lang === null ?
      tPractice('courseHeading')
    : t('heading', { language: languageName(setup.lang, i18n.language) });
  return (
    <div className="mx-auto w-full max-w-[42rem]">
      <PageTitle backTo="/practice" backLabel={t('back')}>
        {title}
      </PageTitle>
      <div className="mt-3">
        {setup.lang === null ?
          <PickLanguage setup={setup} />
        : <>
            <LanguageSelect setup={setup} />
            <CourseOf setup={setup} />
          </>
        }
      </div>
    </div>
  );
}
