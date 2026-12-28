/** The courses beside ours: the learner's own, the one that is being written, and the two ways to another one. */
import { useEffect, useState } from 'react';
import type { TFunction } from 'i18next';
import { ArrowRight, Cpu, PenLine } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { Link } from '#app/components/link';
import { Button } from '#app/components/ui/button';
import type { Lang } from '#app/lib/lang';
import { MAKE_PATH, newCourseAddress } from '#app/lib/own-course/addresses';
import { reportError } from '#app/lib/report-error';
import { loadLate } from '#app/lib/shell/late-part';
import type { OpenRun } from '../own/open-run';
import { ownCoursePath, SHARED_COURSES_PATH } from '../own/paths';
import { useShelfRows } from '../own/use-shelf-rows';
import { languageName } from '../text/language-name';
import { Panel } from '../ui/panel';
import { Pill } from '../ui/pill';
import { RowLink } from '../ui/row-link';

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

export interface OwnCourseRowsProps {
  /** The language of the page. A course in another one says so. */
  lang: Lang | null;
  /** Only the courses of this language, and at most so many. All of them when left out. */
  limit?: number;
}

/** The learner's own courses and the one that is being written. Nothing at all before the first one. */
export function OwnCourseRows({ lang, limit }: OwnCourseRowsProps) {
  const { t, i18n } = useTranslation('own');
  const shelf = useShelfRows(lang);
  const run = useOpenRun();
  const isAll = limit === undefined;
  const rows = isAll ? shelf.rows : shelf.rows.filter((row) => row.lang === lang).slice(0, limit);
  const newerApp = isAll ? shelf.newerApp : [];
  if (rows.length + newerApp.length === 0 && run === null) return null;
  return (
    <div>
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
    </div>
  );
}

/** `lang` is the language of the page. */
export function MoreCourses({ lang }: { lang: Lang | null }) {
  const { t } = useTranslation('own');
  const { t: tPractice } = useTranslation('practice');
  return (
    <section aria-label={t('more')} className="grid grid-cols-[minmax(0,1fr)] gap-4">
      <Panel
        title={tPractice('customHeading')}
        badge={
          <Pill tone="hint" icon={Cpu}>
            {tPractice('customBadge')}
          </Pill>
        }
      >
        <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
          <OwnCourseRows lang={lang} />
          <p className="text-sm text-muted-foreground">{t('makeBody')}</p>
        </div>
        <Button asChild variant="outline" className="mt-3 h-11 w-full">
          <Link to={newCourseAddress()}>
            <PenLine aria-hidden="true" />
            {t('make')}
          </Link>
        </Button>
      </Panel>
      <Panel title={t('others')}>
        <p className="text-sm text-muted-foreground">{t('othersBody')}</p>
        <Button asChild variant="outline" className="mt-3 h-11 w-full">
          <Link to={SHARED_COURSES_PATH}>
            {tPractice('sharedOpen')}
            <ArrowRight aria-hidden="true" />
          </Link>
        </Button>
      </Panel>
    </section>
  );
}
