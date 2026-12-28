/** One unit of our course as a tile. Nothing is locked, so every tile leads to its rule and into its exercises. */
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
import { GRAMMAR_TOPICS, grammarOf } from './grammar-topics';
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
}

export function UnitTile({ row, lang, explainIn }: UnitTileProps) {
  const { t } = useTranslation('course');
  const { t: tPractice } = useTranslation('practice');
  const { unit, state } = row;
  const title = unit.title[explainIn];
  const topics = grammarOf(unit.id).topics.map((topic) => t(GRAMMAR_TOPICS[topic]));
  const [example] = unit.rule.examples;
  const isCurrent = state === 'now' || state === 'start';
  return (
    <li
      aria-current={isCurrent ? 'step' : undefined}
      className={cn(
        'group relative flex min-w-0 flex-col items-start rounded-xl border p-4 hover:border-target',
        isCurrent ? 'border-target bg-target-subtle shadow-xs' : 'bg-surface-subtle',
      )}
    >
      <StatePill row={row} t={t} />
      {topics.length > 0 && <span className="mt-3 text-sm font-semibold text-hint">{topics.join(' · ')}</span>}
      <Link
        to={rulePath(unit.id)}
        lang={explainIn}
        className="mt-1 leading-snug font-semibold underline-offset-4 outline-none wrap-anywhere group-hover:underline after:absolute after:inset-0 after:rounded-xl focus-visible:after:ring-[3px] focus-visible:after:ring-ring/50"
      >
        {title}
      </Link>
      {example !== undefined && (
        <span lang={lang} className="mt-1 font-mono text-sm text-muted-foreground wrap-anywhere">
          {plain(example.target)}
        </span>
      )}
      {/* Over the link of the tile, so that each button is its own. At the foot, so that they line up in a row of tiles. */}
      <span className="relative z-10 mt-auto flex w-full flex-wrap gap-2 pt-4">
        <Button asChild variant="outline" className="h-11 flex-1 px-3">
          <Link to={rulePath(unit.id)} aria-label={`${t('readRule')}: ${title}`}>
            <BookOpen aria-hidden="true" />
            {t('readRule')}
          </Link>
        </Button>
        <Button asChild variant={isCurrent ? 'default' : 'outline'} className="h-11 flex-1 px-3">
          <Link to={practisePath(unit.id)} aria-label={`${tPractice('start')}: ${title}`}>
            <Play aria-hidden="true" />
            {tPractice('start')}
          </Link>
        </Button>
      </span>
    </li>
  );
}
