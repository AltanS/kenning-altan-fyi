import { cn } from '#app/lib/utils';

/** Ruled lines that wait for their text. */
export function WaitingLines({ label, isPulsing = true }: { label: string; isPulsing?: boolean }) {
  return (
    <div aria-busy="true">
      <span className="sr-only">{label}</span>
      {['w-3/5', 'w-4/5', 'w-2/5'].map((width) => (
        <div key={width} className="h-11 border-b border-target-border/60 pt-4.5">
          <div className={cn('h-2.75 rounded-sm bg-target/15', width, isPulsing && 'motion-safe:animate-pulse')} />
        </div>
      ))}
    </div>
  );
}
