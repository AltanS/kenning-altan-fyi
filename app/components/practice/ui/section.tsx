import type { ReactNode } from 'react';

import { cn } from '#app/lib/utils';

/** A part of a page: a small bold heading over its boxes or its ruled lines. */
export function Section({ title, className, children }: { title: string; className?: string; children: ReactNode }) {
  return (
    <section className={cn('mt-8', className)}>
      <h2 className="mb-2.5 text-sm font-semibold">{title}</h2>
      {children}
    </section>
  );
}
