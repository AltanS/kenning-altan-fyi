import { useCallback, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router';

import { Link } from '#app/components/link';
import { PANEL } from '#app/components/own-course/panel';
import { useLearner } from '#app/components/practice/learner/use-learner';
import { sectionPath } from '#app/components/practice/plan/sections';
import { languageName } from '#app/components/practice/text/language-name';
import { ContentLoading } from '#app/components/practice/ui/content-loading';
import { PageTitle } from '#app/components/practice/ui/page-title';
import { TextButton } from '#app/components/practice/ui/text-link';
import { Button } from '#app/components/ui/button';
import { useIsOffline } from '#app/hooks/use-is-offline';
import { useLive } from '#app/lib/store/use-live';
import { coursesClient, type Problem } from '#app/lib/shared-courses/client';
import type { CourseList, CourseQuery } from '#app/lib/shared-courses/contract';
import { ALL, readFilters, type LearnerDefaults } from '#app/lib/shared-courses/list-filters';
import { MAKE_PATH, madeCoursePath } from '#app/lib/own-course/addresses';
import type { ShelfEntry } from '#app/lib/own-course/shelf';
import { MINE_PATH } from '#app/lib/shared-courses/paths';
import { standingsOf, type CardStanding, type Standing } from '#app/lib/shared-courses/standing';
import { useEffectiveUserId } from '#app/hooks/use-effective-user-id';
import { cn } from '#app/lib/utils';
import { addressAfter, addressAfterSwitch } from './filter-address';
import { useRequest, useShelf } from './hooks';
import { FiltersBar, type FilterName } from './list-filters-bar';
import { ListRow } from './list-row';
import { Notice } from './parts';

const NONE: CardStanding[] = [];

export function ListScreen() {
  const { t } = useTranslation('shared');
  const userId = useEffectiveUserId();
  const learner = useLearner();
  return (
    <div className="mx-auto w-full max-w-6xl">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <PageTitle backTo={sectionPath('talk')} backLabel={t('course:back')}>
            {t('title')}
          </PageTitle>
          <p className="mt-2 max-w-[60ch] text-sm text-muted-foreground">{t('intro')}</p>
        </div>
        {userId !== null && (
          <Button asChild variant="outline" className="h-11 px-4">
            <Link to={MINE_PATH}>{t('mineTitle')}</Link>
          </Button>
        )}
      </div>
      {learner === null ? <ContentLoading /> : <Catalogue learner={learner} />}
    </div>
  );
}

function useFirstPageOnSwitch({ lang }: LearnerDefaults, setParams: ReturnType<typeof useSearchParams>[1]): void {
  const last = useRef(lang);
  useEffect(() => {
    if (last.current === lang) return;
    last.current = lang;
    setParams(addressAfterSwitch, { replace: true });
  }, [lang, setParams]);
}

function Catalogue({ learner }: { learner: LearnerDefaults }) {
  const [params, setParams] = useSearchParams();
  useFirstPageOnSwitch(learner, setParams);
  const { lang, level, explainIn, page } = readFilters(params, learner);
  const load = useCallback(() => coursesClient.list({ lang, level, explainIn, page }), [lang, level, explainIn, page]);
  const { value, reload } = useRequest(load);
  const set = (name: FilterName | 'page', next: string): void =>
    setParams(addressAfter(params, { name, value: next }, learner.lang), { replace: name !== 'page' });
  const query: CourseQuery = { lang, level, explainIn, page };
  return (
    <>
      <FiltersBar query={query} learning={learner.lang} onChange={set} />
      {value === null && <ContentLoading />}
      {value?.ok === false && <ListProblem problem={value.problem} onRetry={reload} />}
      {value?.ok === true && <Results list={value.value} query={query} onSet={set} />}
    </>
  );
}

function ListProblem({ problem, onRetry }: { problem: Problem; onRetry: () => void }) {
  const { t } = useTranslation('shared');
  const isOffline = useIsOffline() || problem === 'offline';
  return (
    <Notice>
      <output>{t(isOffline ? 'offline' : 'failed')}</output>
      <TextButton onClick={onRetry}>{t('practice:tryAgain')}</TextButton>
    </Notice>
  );
}

function Results({ list, query, onSet }: { list: CourseList; query: CourseQuery; onSet: (name: FilterName | 'page', value: string) => void }) {
  const { t } = useTranslation('shared');
  const shelf = useShelf();
  const here = useLive(useCallback(() => shelf.list(), [shelf]), null);
  const standings = useLive(useCallback(() => standingsOf(shelf, list.courses), [shelf, list.courses]), NONE);
  if (list.courses.length === 0 && list.page === 1) {
    if (here === null) return <ContentLoading />;
    const own = here.courses.filter(({ origin }) => origin.from !== 'community');
    return <Empty query={query} own={own} onAllLanguages={() => onSet('lang', ALL)} />;
  }
  const kindOf = (id: string): Standing['kind'] => standings.find((standing) => standing.id === id)?.kind ?? 'absent';
  return (
    <section className="mt-6">
      <h3 className="mb-3 text-sm font-semibold tabular-nums">
        <output>{t('count', { count: list.total })}</output>
      </h3>
      <ul className="grid grid-cols-[minmax(0,1fr)] gap-4 md:grid-cols-2">
        {list.courses.map((card) => (
          <ListRow key={card.id} card={card} standing={kindOf(card.id)} />
        ))}
      </ul>
      {list.pages > 1 && (
        <nav className="mt-6 flex items-center justify-between gap-3 text-sm">
          <Button variant="outline" className="h-11" disabled={list.page <= 1} onClick={() => onSet('page', String(list.page - 1))}>
            {t('previous')}
          </Button>
          <span className="text-center text-muted-foreground tabular-nums">{t('pageOf', { page: list.page, pages: list.pages })}</span>
          <Button variant="outline" className="h-11" disabled={list.page >= list.pages} onClick={() => onSet('page', String(list.page + 1))}>
            {t('next')}
          </Button>
        </nav>
      )}
    </section>
  );
}

interface EmptyProps {
  query: CourseQuery;
  /** The courses on this device that the reader may share. */
  own: readonly ShelfEntry[];
  onAllLanguages: () => void;
}

/** One way on: share what is there, or make something first. */
function Empty({ query, own, onAllLanguages }: EmptyProps) {
  const { t, i18n } = useTranslation('shared');
  const title = query.lang === undefined ? t('emptyAll') : t('emptyTitle', { language: languageName(query.lang, i18n.language) });
  const [first] = own;
  const way =
    first === undefined ? { to: MAKE_PATH, label: t('make') } : { to: own.length === 1 ? madeCoursePath(first.id) : sectionPath('talk'), label: t('emptyShare') };
  return (
    <div className={cn('mt-6 p-5 sm:p-6', PANEL)}>
      <output className="block text-lg leading-snug font-semibold tracking-tight text-balance">{title}</output>
      <p className="mt-1.5 max-w-[60ch] text-sm text-muted-foreground">{t('emptyBody')}</p>
      <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2">
        <Button asChild className="h-11 flex-1 px-5 whitespace-normal sm:flex-none">
          <Link to={way.to}>{way.label}</Link>
        </Button>
        {query.lang !== undefined && <TextButton onClick={onAllLanguages}>{t('emptyFilter')}</TextButton>}
      </div>
    </div>
  );
}
