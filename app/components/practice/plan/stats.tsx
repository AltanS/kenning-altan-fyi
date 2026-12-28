/** A few numbers in a row, each with the words that say what it counts. */
export interface Stat {
  label: string;
  value: string | number;
}

export function Stats({ stats }: { stats: readonly Stat[] }) {
  if (stats.length === 0) return null;
  return (
    <dl className="mt-5 grid grid-cols-2 gap-2.5 sm:grid-cols-[repeat(auto-fit,minmax(7rem,1fr))] sm:gap-3">
      {stats.map(({ label, value }) => (
        <div
          key={label}
          className="flex min-w-0 flex-col-reverse justify-end rounded-xl border bg-surface-subtle px-4 py-3 max-sm:last:odd:col-span-2"
        >
          <dt className="text-xs text-muted-foreground">{label}</dt>
          <dd className="text-2xl leading-tight font-bold tracking-tight tabular-nums">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
