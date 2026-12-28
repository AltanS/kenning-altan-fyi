import type { ReactNode } from 'react';
import { ChevronRight, type LucideIcon } from 'lucide-react';

import { Link } from '#app/components/link';
import { cn } from '#app/lib/utils';
import { PANEL } from '../ui/panel';

export interface EntryCardProps {
  to: string;
  icon: LucideIcon;
  title: string;
  /** What waits there right now. */
  children: ReactNode;
}

/** The way into another part of Practice. The whole card is the link. */
export function EntryCard({ to, icon: Icon, title, children }: EntryCardProps) {
  return (
    <Link
      to={to}
      className={cn(
        PANEL,
        'group flex h-full items-start gap-3.5 outline-none hover:border-target focus-visible:ring-[3px] focus-visible:ring-ring/50 sm:p-5',
      )}
    >
      <span className="grid size-10 shrink-0 place-items-center rounded-xl border border-target-border bg-target-subtle text-target">
        <Icon aria-hidden="true" className="size-5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-display text-lg leading-snug font-semibold tracking-tight underline-offset-4 group-hover:underline">
          {title}
        </span>
        <span className="mt-0.5 block text-sm text-muted-foreground tabular-nums">{children}</span>
      </span>
      <ChevronRight aria-hidden="true" className="mt-1 size-4 shrink-0 text-muted-foreground" />
    </Link>
  );
}
