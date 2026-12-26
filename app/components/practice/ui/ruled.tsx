import { cn } from '#app/lib/utils';

const WIDTHS = ['w-3/5', 'w-2/5', 'w-1/2'] as const;

/** Three ruled lines with grey text, while a page loads. */
export function RuledLines() {
  return (
    <div aria-hidden="true" className="mt-6 motion-safe:animate-pulse">
      {WIDTHS.map((width) => (
        <div key={width} className="flex h-11 items-end border-b pb-3">
          <div className={cn('h-3 rounded-sm bg-accent', width)} />
        </div>
      ))}
    </div>
  );
}
