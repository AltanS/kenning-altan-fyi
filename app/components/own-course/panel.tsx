/**
 * The boxes of these pages: one for each thing that belongs together, and a heavier one for what the learner came for.
 * On a wide screen the work stands at the left and what goes with it at the right. On a phone it is one column.
 */
import type { ReactNode } from 'react';

import { cn } from '#app/lib/utils';

export const PANEL = 'rounded-xl border bg-card shadow-sm';

/** The one card of a screen that comes first. */
export const FOCAL_PANEL = 'rounded-2xl border border-border-strong bg-card shadow-md';

/** The two columns. `minmax(0, 1fr)` on a phone too, or one long word would push the page sideways. */
export const SPLIT = 'grid grid-cols-[minmax(0,1fr)] items-start gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(280px,0.8fr)]';

/** The column at the right. It stays in sight while the longer one moves. */
export const RAIL = 'grid grid-cols-[minmax(0,1fr)] gap-4 lg:sticky lg:top-6';

export interface PanelProps {
  title: string;
  /** One quiet sentence under the title. */
  note?: string;
  /** At the right of the title, such as "Change". */
  action?: ReactNode;
  className?: string;
  children: ReactNode;
}

export function Panel({ title, note, action, className, children }: PanelProps) {
  return (
    <section className={cn(PANEL, className)}>
      <div className="border-b px-4 py-3">
        <div className="flex items-baseline justify-between gap-4">
          <h2 className="min-w-0 font-display text-base font-semibold tracking-tight">{title}</h2>
          {action}
        </div>
        {note !== undefined && <p className="mt-1 max-w-[60ch] text-sm text-muted-foreground">{note}</p>}
      </div>
      {children}
    </section>
  );
}
