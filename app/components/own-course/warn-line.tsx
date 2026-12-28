/** One sentence about a model that a learner should read before something starts. The sign says so, and not the colour alone. */
import type { ReactNode } from 'react';
import { TriangleAlert } from 'lucide-react';

import { cn } from '#app/lib/utils';
import { BOX, INK } from './tones';

export function WarnLine({ children }: { children: ReactNode }) {
  return (
    <p className={cn('flex gap-2.5 rounded-lg px-3 py-2.5 text-sm', BOX.hint)}>
      <TriangleAlert aria-hidden="true" className={cn('mt-0.5 size-4 shrink-0', INK.hint)} />
      <span className="max-w-[60ch] min-w-0">{children}</span>
    </p>
  );
}
