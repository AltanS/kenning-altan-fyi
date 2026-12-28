/** How far the writing is: the title, the parts that are ready, one bar for each part, and the button that stops it. */
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import type { PartState } from '#app/lib/own-course/part-line-of';
import { cn } from '#app/lib/utils';
import { inPlace } from './in-place';

const BAR = {
  ready: 'bg-brand-ink',
  writing: 'pulse-soft bg-brand-ink/50',
  checking: 'pulse-soft bg-brand-ink/50',
  failed: 'bg-warning',
  notYet: 'bg-accent',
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
    <div className="border-b p-4">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          {title !== undefined && <p className="text-sm break-words text-muted-foreground">{title}</p>}
          <p className="mt-0.5 text-2xl leading-tight font-semibold tracking-tight text-balance tabular-nums">{t('ready', { count: ready, total: states.length })}</p>
        </div>
        {action}
      </div>
      {/* The sentence above says the same in words. */}
      <div aria-hidden="true" className="mt-4 flex gap-1">
        {inPlace(states).map(({ at, entry: state }) => (
          <div key={at} className={cn('h-1.5 flex-1 rounded-full transition-colors', BAR[state])} />
        ))}
      </div>
      {facts !== null && <p className="mt-3 max-w-[60ch] text-sm text-muted-foreground tabular-nums">{facts}</p>}
    </div>
  );
}
