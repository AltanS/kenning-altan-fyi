import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';

export interface CourseRowProps {
  icon: LucideIcon;
  title: string;
  hint: string;
  children: ReactNode;
}

/** One thing that can be done with the course, inside a panel, with its button at the right. */
export function CourseRow({ icon: Icon, title, hint, children }: CourseRowProps) {
  return (
    <div className="flex items-center justify-between gap-4 px-4 py-3">
      <div className="flex min-w-0 gap-2.5">
        <Icon aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
        <div className="min-w-0">
          <p className="text-sm font-medium">{title}</p>
          <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">{hint}</p>
        </div>
      </div>
      {children}
    </div>
  );
}

export const ROW_BUTTON = 'h-11 shrink-0 px-4';
