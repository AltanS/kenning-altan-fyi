import type { TFunction } from 'i18next';
import { ChevronRight } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { Link } from '#app/components/link';
import { Button } from '#app/components/ui/button';
import { plain, type Lang } from '#app/lib/lang';
import { cn } from '#app/lib/utils';
import type { LearnerSetup } from '../learner/learner-setup';
import { practisePath, rulePath } from '../own/paths';
import type { UnitRow } from './unit-states';

function stateText({ state, n }: UnitRow, t: TFunction<'course'>): string {
  if (state === 'practising') return t('stateDone');
  if (state === 'now') return t('stateNow');
  if (state === 'start') return t('stateStart');
  return state === 'next' ? t('stateLater', { n: n - 1 }) : '';
}

export interface UnitLineProps {
  row: UnitRow;
  lang: Lang;
  /** The language of the title. */
  explainIn: LearnerSetup['explainIn'];
}

/** One part of an own course, as a row of a list. The part where the learner is has the buttons. */
export function UnitLine({ row, lang, explainIn }: UnitLineProps) {
  const { t } = useTranslation('course');
  const { t: tPractice } = useTranslation('practice');
  const { unit, n, state } = row;
  const [example] = unit.rule.examples;
  const isCurrent = state === 'now' || state === 'start';
  const isLater = state === 'later' || state === 'next';
  return (
    <li
      className={cn(
        'group relative grid grid-cols-[2rem_1fr_auto] items-baseline gap-x-2 border-b px-3 py-3.5',
        isCurrent && 'bg-target-subtle py-4',
      )}
    >
      <span aria-hidden="true" className="text-sm text-muted-foreground tabular-nums">
        {n}
      </span>
      <Link
        to={rulePath(unit.id)}
        lang={explainIn}
        className={cn(
          'min-w-0 font-semibold underline-offset-4',
          // A row that is one link says so with its arrow. The unit of now has buttons, so its title is a link of its own.
          isCurrent ?
            'col-start-2 col-end-4 underline hover:no-underline'
          : 'group-hover:underline after:absolute after:inset-0',
          isLater && 'text-muted-foreground',
        )}
      >
        {unit.title[explainIn]}
      </Link>
      <span
        className={cn(
          'flex items-center gap-2 text-xs text-muted-foreground',
          isCurrent && 'col-start-2 col-end-4 row-start-1 mb-0.5 font-semibold text-target',
        )}
      >
        {stateText(row, t)}
        {/* Without a word beside it the arrow would stand on the baseline, higher than in the other rows. */}
        {!isCurrent && (
          <ChevronRight aria-hidden="true" className={cn('size-4 self-center', state === 'later' && 'translate-y-1')} />
        )}
      </span>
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
            <Link to={practisePath(unit.id)}>{tPractice('start')}</Link>
          </Button>
          <Button asChild variant="outline" className="h-11 px-4">
            <Link to={rulePath(unit.id)}>{t('openRule')}</Link>
          </Button>
        </span>
      )}
    </li>
  );
}
