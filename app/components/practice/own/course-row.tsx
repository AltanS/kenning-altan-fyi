import type { ReactNode } from 'react';

/** One ruled row about the course, with its button at the right. */
export function CourseRow({ title, hint, children }: { title: string; hint: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 border-b py-3">
      <div className="min-w-0">
        <p>{title}</p>
        <p className="text-xs text-muted-foreground">{hint}</p>
      </div>
      {children}
    </div>
  );
}

export const ROW_BUTTON = 'h-11 shrink-0 px-4';
