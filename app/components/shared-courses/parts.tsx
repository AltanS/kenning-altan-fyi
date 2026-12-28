/** The small pieces that the screens of the shared courses have in common. */
import type { ReactNode } from 'react';
import { ArrowLeft } from 'lucide-react';

import { Link } from '#app/components/link';
import { PANEL } from '#app/components/own-course/panel';
import { Button } from '#app/components/ui/button';
import type { Lang } from '#app/lib/lang';
import { cn } from '#app/lib/utils';

/** The one filled button of a screen: wide on a phone, as wide as its text above that. */
export const MAIN_BUTTON = 'h-11 w-full whitespace-normal sm:w-auto sm:px-5';

export interface BackTitleProps {
  backTo: string;
  backLabel: string;
  /** The language of the title, when it is the title of a course. */
  lang?: Lang;
  children: ReactNode;
}

/** A title with words of the learned language, so in the sans face: the display face has no ş, ğ and İ. */
export function BackTitle({ backTo, backLabel, lang, children }: BackTitleProps) {
  return (
    <div className="-ml-3 flex items-center gap-1">
      <Button asChild variant="ghost" className="size-11 shrink-0">
        <Link to={backTo} aria-label={backLabel}>
          <ArrowLeft aria-hidden="true" className="size-4" />
        </Link>
      </Button>
      <h2 lang={lang} className="min-w-0 text-xl leading-tight font-semibold tracking-tight wrap-anywhere">
        {children}
      </h2>
    </div>
  );
}

/** A sentence about the state of the page, and the way on under it. */
export function Notice({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cn('mt-6 grid justify-items-start gap-1.5 p-4 text-sm sm:p-5', PANEL, className)}>{children}</div>;
}

/** Lines that belong together, in one box. */
export function Ruled({ children }: { children: ReactNode }) {
  return <ul className={cn('divide-y', PANEL)}>{children}</ul>;
}

export function RuledItem({ children }: { children: ReactNode }) {
  return <li className="px-4 py-3 text-sm break-words">{children}</li>;
}
