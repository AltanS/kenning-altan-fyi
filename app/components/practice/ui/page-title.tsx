import type { ReactNode } from 'react';
import { ArrowLeft } from 'lucide-react';

import { Link } from '#app/components/link';
import { Button } from '#app/components/ui/button';

/** The name of a screen below Practice, with the way back beside it. */
export function PageTitle({ backTo, backLabel, children }: { backTo: string; backLabel: string; children: ReactNode }) {
  return (
    <div className="-ml-3 flex items-center gap-1">
      <Button asChild variant="ghost" className="size-11 shrink-0">
        <Link to={backTo} aria-label={backLabel}>
          <ArrowLeft aria-hidden="true" className="size-4" />
        </Link>
      </Button>
      <h2 className="min-w-0 font-display text-xl font-semibold tracking-tight">{children}</h2>
    </div>
  );
}
