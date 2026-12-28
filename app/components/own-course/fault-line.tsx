/** What has to change before something can go on. It is read aloud when it appears. */
import type { ReactNode } from 'react';
import { TriangleAlert } from 'lucide-react';

import { cn } from '#app/lib/utils';

export function FaultLine({ id, className, children }: { id?: string; className?: string; children: ReactNode }) {
  return (
    <p id={id} role="alert" className={cn('mt-2 flex items-start gap-2 text-sm', className)}>
      <TriangleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-warning" />
      <span className="min-w-0">{children}</span>
    </p>
  );
}
