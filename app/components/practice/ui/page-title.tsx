import type { ReactNode } from 'react';
import { ArrowLeft } from 'lucide-react';

import { Link } from '#app/components/link';
import { Button } from '#app/components/ui/button';
import type { Lang } from '#app/lib/lang';
import { cn } from '#app/lib/utils';

export interface PageTitleProps {
  backTo: string;
  backLabel: string;
  /**
   * The language of a title that a model wrote. It stands in the text face, since the display face has no ş, ğ and İ.
   * null: the learner wrote it, in a language we do not know.
   */
  writtenIn?: Lang | null;
  children: ReactNode;
}

/** The name of a screen below Practice, with the way back beside it. */
export function PageTitle({ backTo, backLabel, writtenIn, children }: PageTitleProps) {
  return (
    <div className="-ml-3 flex items-center gap-1">
      <Button asChild variant="ghost" className="size-11 shrink-0">
        <Link to={backTo} aria-label={backLabel}>
          <ArrowLeft aria-hidden="true" className="size-4" />
        </Link>
      </Button>
      <h2
        lang={writtenIn ?? undefined}
        className={cn(
          'min-w-0 text-xl font-semibold tracking-tight wrap-anywhere',
          writtenIn === undefined && 'font-display',
        )}
      >
        {children}
      </h2>
    </div>
  );
}
