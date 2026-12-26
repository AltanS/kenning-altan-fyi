import type { ReactNode } from 'react';
import { ChevronRight } from 'lucide-react';

import { Link } from '#app/components/link';

/** One ruled row that leads to another screen. */
export function RowLink({ to, title, children }: { to: string; title: ReactNode; children: ReactNode }) {
  return (
    <Link
      to={to}
      className="group -mt-px grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-0.5 border-y py-3.5 first:mt-0"
    >
      <span className="font-semibold underline-offset-4 group-hover:underline">{title}</span>
      <ChevronRight aria-hidden="true" className="row-span-2 size-4" />
      <span className="text-xs text-muted-foreground">{children}</span>
    </Link>
  );
}
