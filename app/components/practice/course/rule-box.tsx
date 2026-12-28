import type { ReactNode } from 'react';
import { BookOpen } from 'lucide-react';

import { cn } from '#app/lib/utils';
import { TONE_BOX } from '../ui/tones';

/** A rule, wherever it stands: violet, with a dotted line and a book. */
export function RuleBox({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <div className={cn('flex items-start gap-3 rounded-xl p-4', TONE_BOX.hint, className)}>
      <BookOpen aria-hidden="true" className="mt-1 size-5 shrink-0 text-hint" />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
