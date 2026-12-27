/** One sentence that a learner should read before something starts. The icon says so, and not the colour alone. */
import type { ReactNode } from 'react';
import { TriangleAlert } from 'lucide-react';

export function WarnLine({ children }: { children: ReactNode }) {
  return (
    <p className="mt-4 flex max-w-[60ch] gap-2.5 text-sm">
      <TriangleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-warning" />
      <span>{children}</span>
    </p>
  );
}
