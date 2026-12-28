/** One sentence that a learner should read before something starts, as the last rows of a panel. The icon says so, and not the colour alone. */
import type { ReactNode } from 'react';
import { TriangleAlert } from 'lucide-react';

export function WarnLine({ children }: { children: ReactNode }) {
  return (
    <p className="flex gap-2.5 border-t px-4 py-3 text-sm">
      <TriangleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-warning" />
      <span className="max-w-[60ch] min-w-0">{children}</span>
    </p>
  );
}
