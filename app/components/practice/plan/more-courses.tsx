/** The courses beside ours: the learner's own, the one that is being written, and the two ways to another one. */
import { useEffect, useState } from 'react';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';

import type { Lang } from '#app/lib/lang';
import { MAKE_PATH, newCourseAddress } from '#app/lib/own-course/addresses';
import { reportError } from '#app/lib/report-error';
import { loadLate } from '#app/lib/shell/late-part';
import type { OpenRun } from '../own/open-run';
import { ownCoursePath, SHARED_COURSES_PATH } from '../own/paths';
import { useShelfRows } from '../own/use-shelf-rows';
import { languageName } from '../text/language-name';
import { RowLink } from '../ui/row-link';
import { Section } from '../ui/section';

const loadOpenRun = loadLate(() => import('../own/open-run'));

/** The course that is being written. null while nothing is known, and when there is none. */
function useOpenRun(): OpenRun | null {
  const [run, setRun] = useState<OpenRun | null>(null);
  useEffect(() => {
    let isCurrent = true;
    let stop = (): void => undefined;
    const watch = async (): Promise<void> => {
      const { watchOpenRun } = await loadOpenRun();
      if (isCurrent) stop = watchOpenRun(setRun);
    };
    watch().catch((cause: Error) => reportError(cause, { operation: 'load-open-run' }));
    return () => {
      isCurrent = false;
      stop();
    };
  }, []);
  return run;
}

export function openRunText({ state, ready }: OpenRun, t: TFunction<'own'>): string {
  if (state === 'unplanned') return t('runUnplanned');
  if (state === 'planned') return t('runPlanned');
  if (state === 'done') return t('runDone');
  if (state === 'again') return t('runAgain');
  if (state === 'writing') return ready === null ? t('stateWriting') : t('runWriting', ready);
  return ready === null ? t('runStopped') : t('runStoppedAt', ready);
}

/** `lang` is the language of the page. A course in another one says so. */
export function MoreCourses({ lang }: { lang: Lang | null }) {
  const { t, i18n } = useTranslation('own');
  const { rows, newerApp } = useShelfRows(lang);
  const run = useOpenRun();
  return (
    <Section title={t('more')}>
      {rows.map((row) => (
        <RowLink key={row.id} to={ownCoursePath(row.id)} title={<span lang={row.explainIn}>{row.title}</span>}>
          <span className="tabular-nums">
            {row.isCopy && `${t('copy')}. `}
            {row.lang !== lang && `${languageName(row.lang, i18n.language)}. `}
            {t('partOf', { n: row.n, total: row.total })}
          </span>
        </RowLink>
      ))}
      {newerApp.map(({ id, title, explainIn }) => (
        <RowLink key={id} to={ownCoursePath(id)} title={<span lang={explainIn ?? undefined}>{title}</span>}>
          {t('needsNewerApp')}
        </RowLink>
      ))}
      {run !== null && (
        <RowLink to={MAKE_PATH} title={run.title}>
          <span className="tabular-nums">{openRunText(run, t)}</span>
        </RowLink>
      )}
      <RowLink to={newCourseAddress()} title={t('make')}>
        {t('makeBody')}
      </RowLink>
      <RowLink to={SHARED_COURSES_PATH} title={t('others')}>
        {t('othersBody')}
      </RowLink>
    </Section>
  );
}
