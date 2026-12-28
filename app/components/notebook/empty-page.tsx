import type { ReactNode } from 'react';

/** An empty page is not an error: one sentence about what will be here, one action, three ruled lines. */
export function EmptyPage({ title, body, children }: { title: string; body: string; children?: ReactNode }) {
  return (
    <div className="rounded-2xl border bg-card p-6 shadow-sm sm:p-8">
      <h2 className="font-display text-[1.375rem] font-semibold tracking-tight">{title}</h2>
      <p className="mt-1.5 max-w-[46ch] text-muted-foreground">{body}</p>
      {children !== undefined && <div className="mt-4 flex flex-wrap gap-2">{children}</div>}
      <div className="mt-6" aria-hidden="true">
        <div className="h-11 border-b" />
        <div className="h-11 border-b" />
        <div className="h-11 border-b" />
      </div>
    </div>
  );
}
