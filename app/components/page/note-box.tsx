import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

import { cn } from '#app/lib/utils';

export interface NoteBoxProps {
  icon: LucideIcon;
  title: string;
  body: string;
  /** Something went wrong. The icon and the broken line say it too, so the colour is not alone. */
  isWarning?: boolean;
  children?: ReactNode;
}

/** A plain message where an answer would stand: what happened, what is still there, and one thing to do. */
export function NoteBox({ icon: Icon, title, body, isWarning = false, children }: NoteBoxProps) {
  return (
    <div
      className={cn(
        'flex min-w-0 gap-3 rounded-2xl border p-5 shadow-sm',
        isWarning ? 'border-dashed border-miss-border bg-miss-subtle' : 'bg-card',
      )}
    >
      <Icon className={cn('mt-0.5 size-5 shrink-0', isWarning && 'text-miss')} aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <p className="font-semibold">{title}</p>
        <p className="mt-1 max-w-[60ch] text-sm text-muted-foreground">{body}</p>
        <div className="mt-3 empty:hidden">{children}</div>
      </div>
    </div>
  );
}
