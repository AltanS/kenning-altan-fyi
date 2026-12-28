import type { ReactNode } from 'react';

/** The twin of the input card. It settles from the box, which is where the text went in. */
export function AnswerCard({ label, children }: { label: string; children: ReactNode }) {
  return (
    <section
      aria-label={label}
      className="rounded-2xl border bg-card p-5 text-card-foreground shadow-sm motion-safe:animate-in motion-safe:duration-300 motion-safe:fade-in motion-safe:slide-in-from-top-6"
    >
      {children}
    </section>
  );
}
