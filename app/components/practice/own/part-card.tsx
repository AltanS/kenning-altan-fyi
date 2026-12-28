/** The cards of the page of an own course: one for each part, and one for the dialogue. The whole card is the link. */
import type { ReactNode } from 'react';
import { ChevronRight, CircleCheck, MapPin, MessagesSquare } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { Link } from '#app/components/link';
import { PANEL } from '#app/components/own-course/panel';
import { Pill } from '#app/components/own-course/pill';
import { BOX, INK } from '#app/components/own-course/tones';
import { plain, type ExplainLang, type Lang } from '#app/lib/lang';
import { cn } from '#app/lib/utils';
import type { UnitRow } from '../course/unit-states';
import { rulePath } from './paths';

interface CardLinkProps {
  to: string;
  /** What stands at the left: a number, or a sign. */
  mark: ReactNode;
  /** The learner is here. */
  isCurrent?: boolean;
  children: ReactNode;
}

function CardLink({ to, mark, isCurrent = false, children }: CardLinkProps) {
  return (
    <Link
      to={to}
      className={cn(
        'group flex gap-3 p-4 transition-all duration-200 outline-none hover:border-target-border hover:shadow-md focus-visible:ring-[3px] focus-visible:ring-ring/50',
        PANEL,
        isCurrent && BOX.target,
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          'flex size-9 shrink-0 items-center justify-center rounded-lg border text-sm font-semibold tabular-nums',
          isCurrent ? 'border-target-border bg-card text-target' : 'bg-surface-subtle text-muted-foreground',
        )}
      >
        {mark}
      </span>
      <div className="min-w-0 flex-1">{children}</div>
      <ChevronRight aria-hidden="true" className="size-4 shrink-0 self-center text-muted-foreground" />
    </Link>
  );
}

const TITLE = 'min-w-0 font-semibold break-words underline-offset-4 group-hover:underline';

function StatePill({ state }: Pick<UnitRow, 'state'>) {
  const { t } = useTranslation('course');
  if (state === 'practising') {
    return (
      <Pill tone="success" icon={CircleCheck}>
        {t('stateDone')}
      </Pill>
    );
  }
  if (state !== 'now' && state !== 'start') return null;
  return (
    <Pill tone="target" icon={MapPin} className="bg-card">
      {t(state === 'now' ? 'stateNow' : 'stateStart')}
    </Pill>
  );
}

/** One part, with its first example as a taste of the language. */
export function PartCard({ row: { unit, n, state }, lang, explainIn }: { row: UnitRow; lang: Lang; explainIn: ExplainLang }) {
  const [example] = unit.rule.examples;
  return (
    <li>
      <CardLink to={rulePath(unit.id)} mark={n} isCurrent={state === 'now' || state === 'start'}>
        <span className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
          <span lang={explainIn} className={TITLE}>
            {unit.title[explainIn]}
          </span>
          <StatePill state={state} />
        </span>
        {example !== undefined && (
          <span lang={lang} className="mt-1 block text-[0.9375rem] break-words text-muted-foreground">
            {plain(example.target)}
          </span>
        )}
      </CardLink>
    </li>
  );
}

export function DialogueCard({ to, title, explainIn, children }: { to: string; title: string; explainIn: ExplainLang; children: ReactNode }) {
  return (
    <CardLink to={to} mark={<MessagesSquare className={cn('size-4.5', INK.target)} />}>
      <span lang={explainIn} className={cn('block', TITLE)}>
        {title}
      </span>
      <span className="mt-0.5 block text-sm text-muted-foreground">{children}</span>
    </CardLink>
  );
}
