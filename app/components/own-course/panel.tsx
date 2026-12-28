/**
 * The one box of these pages, for what belongs together: something to fill in, what it costs, why nothing moves.
 * The content of a course is no box. Its parts, words and examples stand on ruled lines.
 */
import type { ReactNode } from 'react';

import { cn } from '#app/lib/utils';

export const PANEL = 'rounded-lg border bg-card shadow-sm';

export interface PanelProps {
  title: string;
  /** One quiet sentence under the title. */
  note?: string;
  className?: string;
  children: ReactNode;
}

export function Panel({ title, note, className, children }: PanelProps) {
  return (
    <section className={cn('mt-6', PANEL, className)}>
      <div className="border-b px-4 py-3">
        <h2 className="text-sm font-semibold">{title}</h2>
        {note !== undefined && <p className="mt-1 max-w-[60ch] text-sm text-muted-foreground">{note}</p>}
      </div>
      {children}
    </section>
  );
}
