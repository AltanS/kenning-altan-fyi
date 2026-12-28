/** One unit of our course as a tile. Nothing is locked, so every tile leads to its rule. */
import type { TFunction } from 'i18next';
import { BookOpen, Check, MapPin, Play } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { Link } from '#app/components/link';
import { Button } from '#app/components/ui/button';
import { plain, type Lang } from '#app/lib/lang';
import { cn } from '#app/lib/utils';
import type { LearnerSetup } from '../learner/learner-setup';
import { practisePath, rulePath } from '../own/paths';
import { Pill } from '../ui/pill';
import type { UnitRow } from './unit-states';

/** Its number, and what the learner has to do with it: here now, or in practice already. */
function StatePill({ row: { n, state }, t }: { row: UnitRow; t: TFunction<'course'> }) {
  const isCurrent = state === 'now' || state === 'start';
  return (
    <span className="flex flex-wrap items-center gap-1.5">
      <Pill tone="neutral" className="bg-card tabular-nums">
        {t('unit', { n })}
      </Pill>
      {isCurrent && (
        <Pill tone="target" icon={MapPin} className="bg-card">
          {t(state === 'now' ? 'current' : 'stateStart')}
        </Pill>
      )}
      {state === 'practising' && (
        <Pill tone="success" icon={Check}>
          {t('stateDone')}
        </Pill>
      )}
    </span>
  );
}

export interface UnitTileProps {
  row: UnitRow;
  lang: Lang;
  /** The language of the title. */
  explainIn: LearnerSetup['explainIn'];
  /** The unit of now has its own buttons where the page has no other one. */
  hasActions?: boolean;
}

export function UnitTile({ row, lang, explainIn, hasActions = false }: UnitTileProps) {
  const { t } = useTranslation('course');
  const { t: tPractice } = useTranslation('practice');
  const { unit, state } = row;
  const [example] = unit.rule.examples;
  const isCurrent = state === 'now' || state === 'start';
  const isWide = isCurrent && hasActions;
  return (
    <li
      aria-current={isCurrent ? 'step' : undefined}
      className={cn(
        'group relative flex min-w-0 flex-col items-start rounded-xl border p-4 hover:border-target',
        isCurrent ? 'border-target bg-target-subtle shadow-xs' : 'bg-surface-subtle',
        isWide && 'sm:col-span-2',
      )}
    >
      <StatePill row={row} t={t} />
      <Link
        to={rulePath(unit.id)}
        lang={explainIn}
        className="mt-2.5 leading-snug font-semibold underline-offset-4 outline-none group-hover:underline after:absolute after:inset-0 after:rounded-xl focus-visible:after:ring-[3px] focus-visible:after:ring-ring/50"
      >
        {unit.title[explainIn]}
      </Link>
      {example !== undefined && (
        <span lang={lang} className="mt-1 font-mono text-sm text-muted-foreground wrap-anywhere">
          {plain(example.target)}
        </span>
      )}
      {isWide && (
        // Over the link of the tile, so that each button is its own.
        <span className="relative z-10 mt-4 flex flex-wrap gap-2">
          <Button asChild className="h-11 px-4">
            <Link to={practisePath(unit.id)}>
              <Play aria-hidden="true" />
              {tPractice('start')}
            </Link>
          </Button>
          <Button asChild variant="outline" className="h-11 px-4">
            <Link to={rulePath(unit.id)}>
              <BookOpen aria-hidden="true" />
              {t('openRule')}
            </Link>
          </Button>
        </span>
      )}
    </li>
  );
}
