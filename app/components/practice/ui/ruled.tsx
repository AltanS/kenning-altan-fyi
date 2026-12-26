import { cn } from '#app/lib/utils';

const WIDTHS = ['w-3/5', 'w-2/5', 'w-1/2'] as const;

/** Three ruled lines. Empty paper when there is nothing yet, and grey text while it loads. */
export function RuledLines({ isLoading = false }: { isLoading?: boolean }) {
  return (
    <div aria-hidden="true" className={cn('mt-6', isLoading && 'motion-safe:animate-pulse')}>
      {WIDTHS.map((width) => (
        <div key={width} className="flex h-11 items-end border-b pb-3">
          {isLoading && <div className={cn('h-3 rounded-sm bg-accent', width)} />}
        </div>
      ))}
    </div>
  );
}
