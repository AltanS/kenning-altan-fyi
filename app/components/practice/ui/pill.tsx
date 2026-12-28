import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';

import { cn } from '#app/lib/utils';
import { TONE_BOX, TONE_INK, type Tone } from './tones';

export interface PillProps {
  tone: Tone;
  /** Without one the words alone have to say it. */
  icon?: LucideIcon;
  className?: string;
  children: ReactNode;
}

/** A few words with a meaning. Long ones take a second line and are not cut. */
export function Pill({ tone, icon: Icon, className, children }: PillProps) {
  return (
    <span
      className={cn(
        'inline-flex max-w-full items-center gap-1.5 rounded-2xl px-2.5 py-0.5 text-xs font-semibold tabular-nums',
        TONE_BOX[tone],
        TONE_INK[tone],
        className,
      )}
    >
      {Icon !== undefined && <Icon aria-hidden="true" className="size-3.5 shrink-0" />}
      <span className="min-w-0 wrap-anywhere">{children}</span>
    </span>
  );
}
