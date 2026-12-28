/** How far the writing is: the title, the parts that are ready, one bar for each part, and the button that stops it. */
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import type { PartState } from '#app/lib/own-course/part-line-of';
import { cn } from '#app/lib/utils';
import { inPlace } from './in-place';

/** A part that failed has stripes, so the bar can be read without its colours. */
const BAR = {
  ready: 'border-success bg-success',
  writing: 'pulse-soft border-target bg-target',
  checking: 'pulse-soft border-target bg-target',
  failed: 'border-miss bg-miss-striped',
  notYet: 'bg-muted',
} as const satisfies Record<PartState, string>;

export interface ProgressHeadProps {
  title: string | undefined;
  /** One for each part, in the order of the course. */
  states: readonly PartState[];
  /** The time and the money until now. */
  facts: string | null;
  /** "Stop", while there is something to stop. */
  action: ReactNode;
}

export function ProgressHead({ title, states, facts, action }: ProgressHeadProps) {
  const { t } = useTranslation('own');
  const ready = states.filter((state) => state === 'ready').length;
  return (
    <div>
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          {title !== undefined && <p className="text-sm break-words text-muted-foreground">{title}</p>}
          <p className="mt-0.5 text-2xl leading-tight font-semibold tracking-tight text-balance tabular-nums">{t('ready', { count: ready, total: states.length })}</p>
        </div>
        {action}
      </div>
      {/* The sentence above says the same in words. */}
      <div aria-hidden="true" className="mt-4 flex gap-1.5">
        {inPlace(states).map(({ at, entry: state }) => (
          <div key={at} className={cn('h-2.5 flex-1 rounded-full border transition-colors', BAR[state])} />
        ))}
      </div>
      {facts !== null && <p className="mt-3 max-w-[60ch] text-sm text-muted-foreground tabular-nums">{facts}</p>}
    </div>
  );
}
