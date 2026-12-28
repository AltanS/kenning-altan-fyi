/** The cards of Practice: one heavy card for what the learner came for, and lighter ones for what goes with it. */
import type { ReactNode } from 'react';

import { cn } from '#app/lib/utils';

export const PANEL = 'rounded-2xl border bg-card p-4 shadow-sm';

/** The one card of a screen that comes first. */
export const FOCAL_PANEL = 'rounded-2xl border border-border-strong bg-card p-5 shadow-md sm:p-6 md:p-7';

/** The page of a screen with two columns. */
export const WIDE_PAGE = 'mx-auto w-full max-w-6xl';

export interface PanelProps {
  title: ReactNode;
  /** At the right of the title: a pill, or a few quiet words. */
  badge?: ReactNode;
  className?: string;
  children: ReactNode;
}

export function Panel({ title, badge, className, children }: PanelProps) {
  return (
    <section className={cn(PANEL, 'sm:p-5', className)}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5">
        <h2 className="min-w-0 font-display text-lg leading-snug font-semibold tracking-tight">{title}</h2>
        {badge}
      </div>
      {children}
    </section>
  );
}
