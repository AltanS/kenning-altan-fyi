import { useId, useState, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';

import { cn } from '#app/lib/utils';
import { PANEL } from './panel';

/** A card beside the thing that matters. On a wide screen it is open. On a phone its title opens it. */
export function RailCard({ title, badge, children }: { title: string; badge: ReactNode; children: ReactNode }) {
  const [isOpen, setIsOpen] = useState(false);
  const bodyId = useId();
  const head = (
    <>
      <span className="min-w-0 font-display text-base leading-snug font-semibold tracking-tight">{title}</span>
      {badge}
    </>
  );
  return (
    <section className={PANEL}>
      <h2>
        <button
          type="button"
          aria-expanded={isOpen}
          aria-controls={bodyId}
          onClick={() => setIsOpen(!isOpen)}
          className="-my-2 flex min-h-11 w-full cursor-pointer items-center gap-3 rounded-sm text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 lg:hidden"
        >
          {head}
          <ChevronDown
            aria-hidden="true"
            className={cn('ml-auto size-4 shrink-0 text-muted-foreground', isOpen && 'rotate-180')}
          />
        </button>
        <span className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 max-lg:hidden">{head}</span>
      </h2>
      <div id={bodyId} className={cn('mt-3', !isOpen && 'max-lg:hidden')}>
        {children}
      </div>
    </section>
  );
}
