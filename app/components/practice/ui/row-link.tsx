import type { ReactNode } from 'react';
import { ChevronRight } from 'lucide-react';

import { Link } from '#app/components/link';

/** The parts of a row, for one that is a button. */
export const ROW =
  'group -mt-px grid w-full cursor-pointer grid-cols-[1fr_auto] items-center gap-x-4 gap-y-0.5 border-y py-3.5 text-left first:mt-0';
export const ROW_TITLE = 'font-semibold underline-offset-4 group-hover:underline';
export const ROW_NOTE = 'text-xs text-muted-foreground';

/** One ruled row that leads to another screen. */
export function RowLink({ to, title, children }: { to: string; title: ReactNode; children: ReactNode }) {
  return (
    <Link to={to} className={ROW}>
      <span className={ROW_TITLE}>{title}</span>
      <ChevronRight aria-hidden="true" className="row-span-2 size-4 text-muted-foreground" />
      <span className={ROW_NOTE}>{children}</span>
    </Link>
  );
}
