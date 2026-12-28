/** What has to change before something can go on. It is read aloud when it appears. */
import type { ReactNode } from 'react';
import { TriangleAlert } from 'lucide-react';

import { cn } from '#app/lib/utils';
import { BOX, INK } from './tones';

export function FaultLine({ id, className, children }: { id?: string; className?: string; children: ReactNode }) {
  return (
    <p id={id} role="alert" className={cn('mt-3 flex items-start gap-2 rounded-lg px-3 py-2 text-sm', BOX.miss, className)}>
      <TriangleAlert aria-hidden="true" className={cn('mt-0.5 size-4 shrink-0', INK.miss)} />
      <span className="min-w-0 break-words">{children}</span>
    </p>
  );
}
