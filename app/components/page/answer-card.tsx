import type { ReactNode } from 'react';

import { cn } from '#app/lib/utils';

const ARRIVES = 'motion-safe:animate-in motion-safe:duration-300 motion-safe:fade-in';

/**
 * The pane of the translation. It is cobalt, the colour of the other language, and on a wide screen it is the right
 * half of the desk, and at least as high as the box beside it.
 */
export const TARGET_PANE =
  'min-w-0 rounded-2xl border border-target-border bg-target-subtle p-5 text-card-foreground shadow-sm';

/** The twin of the input card. */
export function AnswerCard({ label, children }: { label: string; children: ReactNode }) {
  return (
    <section aria-label={label} className={cn(TARGET_PANE, ARRIVES)}>
      {children}
    </section>
  );
}

/** All that belongs to the answer and is not the answer. It has the whole width, under both panes. */
export function MoreCard({ children }: { children: ReactNode }) {
  return (
    <section
      className={cn(
        '@container flex min-w-0 flex-col gap-4 rounded-2xl border bg-card px-5 py-3 text-card-foreground shadow-sm lg:col-span-2',
        ARRIVES,
      )}
    >
      {children}
    </section>
  );
}
