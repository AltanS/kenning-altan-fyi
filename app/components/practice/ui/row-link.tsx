import type { ReactNode } from 'react';
import { ChevronRight } from 'lucide-react';

import { Link } from '#app/components/link';

/** The parts of a row, for one that is a button. */
export const ROW =
  'group grid w-full cursor-pointer grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-0.5 rounded-xl border bg-surface-subtle px-4 py-3 text-left shadow-xs outline-none not-first:mt-2 hover:border-target focus-visible:ring-[3px] focus-visible:ring-ring/50';
export const ROW_TITLE = 'min-w-0 font-semibold underline-offset-4 group-hover:underline';
export const ROW_NOTE = 'text-xs text-muted-foreground';

/** One row that leads to another screen. The whole box is the link. */
export function RowLink({ to, title, children }: { to: string; title: ReactNode; children: ReactNode }) {
  return (
    <Link to={to} className={ROW}>
      <span className={ROW_TITLE}>{title}</span>
      <ChevronRight aria-hidden="true" className="row-span-2 size-4 text-muted-foreground" />
      <span className={ROW_NOTE}>{children}</span>
    </Link>
  );
}
