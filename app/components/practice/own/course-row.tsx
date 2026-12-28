import type { ReactNode } from 'react';

/** One row about the course inside a panel, with its button at the right. */
export function CourseRow({ title, hint, children }: { title: string; hint: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 px-4 py-3">
      <div className="min-w-0">
        <p>{title}</p>
        <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">{hint}</p>
      </div>
      {children}
    </div>
  );
}

export const ROW_BUTTON = 'h-11 shrink-0 px-4';
