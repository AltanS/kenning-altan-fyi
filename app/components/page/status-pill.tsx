/** The small pills of a state and of a language. One place draws them, so a state looks the same on every screen. */
import { Check, Languages, TriangleAlert, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

import { cn } from '#app/lib/utils';

/**
 * Colour, sign and line together, because a colour alone says nothing to many readers (DESIGN.md section 0).
 *
 *   `ready`    it is here, or it is right: a solid line and a tick.
 *   `quiet`    nothing to do and nothing wrong. No sign of its own.
 *   `problem`  it failed, or it cannot be done: a broken line and a warning sign.
 *   `hint`     what a rule or a model says: a dotted line. Give it the sign of its source.
 *   `target`   the language that is learned.
 */
const TONES = {
  ready: { icon: Check, className: 'border-success-border bg-success-subtle text-success' },
  quiet: { icon: null, className: 'bg-surface-subtle text-muted-foreground' },
  problem: { icon: TriangleAlert, className: 'border-dashed border-miss-border bg-miss-subtle text-miss' },
  hint: { icon: null, className: 'border-dotted border-hint-border bg-hint-subtle text-hint' },
  target: { icon: Languages, className: 'border-target-border bg-target-subtle text-target' },
} as const satisfies Record<string, { icon: LucideIcon | null; className: string }>;

export type StatusTone = keyof typeof TONES;

/** The shape alone, for a pill that is a link or a summary. */
export const PILL = 'inline-flex max-w-full items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold';

export function pillClasses(tone: StatusTone): string {
  return cn(PILL, TONES[tone].className);
}

export interface StatusPillProps {
  tone: StatusTone;
  /** Another sign than the one of the tone. */
  icon?: LucideIcon;
  className?: string;
  children: ReactNode;
}

export function StatusPill({ tone, icon, className, children }: StatusPillProps) {
  const Icon = icon ?? TONES[tone].icon;
  return (
    <span className={cn(pillClasses(tone), className)}>
      {Icon !== null && <Icon className="size-3.25 shrink-0" aria-hidden="true" />}
      <span className="min-w-0 wrap-anywhere">{children}</span>
    </span>
  );
}

/** "de → tr" on an entry, or "TR" alone. The code is quiet enough to stand on every row of a list. */
export function LangBadge({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center rounded-full border border-target-border bg-target-subtle px-2 py-0.5 text-xs font-semibold whitespace-nowrap text-target',
        className,
      )}
    >
      {children}
    </span>
  );
}
