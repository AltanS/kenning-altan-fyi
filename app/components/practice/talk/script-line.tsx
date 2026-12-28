/** One line of a talk, as in a page of a play: a name and what is said, over the full width. No bubbles. */
import type { ReactNode } from 'react';
import { PenLine, type LucideIcon } from 'lucide-react';

import { cn } from '#app/lib/utils';
import { TONE_BOX } from '../ui/tones';

export interface ScriptLineProps {
  /** The learner's own line has the colour of the learned language. */
  isOwn: boolean;
  /** Beside the name of the other person: who or what plays it. */
  icon?: LucideIcon;
  name: ReactNode;
  children: ReactNode;
}

export function ScriptLine({ isOwn, icon, name, children }: ScriptLineProps) {
  const Icon = isOwn ? PenLine : icon;
  return (
    <div className={cn('rounded-xl px-4 py-3', isOwn ? TONE_BOX.target : 'border bg-surface-subtle')}>
      <p className={cn('flex items-center gap-1.5 text-xs font-semibold', isOwn && 'text-target')}>
        {Icon !== undefined && <Icon aria-hidden="true" className="size-3.5 shrink-0" />}
        <span className="min-w-0 wrap-anywhere">{name}</span>
      </p>
      {children}
    </div>
  );
}
