/** The page of a talk: the talk in the heavy card, and beside it the scene and what to say. */
import type { ReactNode } from 'react';
import { Drama } from 'lucide-react';

import { cn } from '#app/lib/utils';
import { FOCAL_PANEL, PANEL } from '../ui/panel';

export function TalkLayout({ rail, children }: { rail: ReactNode; children: ReactNode }) {
  return (
    <div className="mt-4 grid grid-cols-[minmax(0,1fr)] items-start gap-4 lg:grid-cols-[minmax(0,1.45fr)_minmax(290px,0.85fr)] lg:gap-6">
      {/* On a phone the scene comes before the first line, as it does when somebody tells it. */}
      <aside className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:sticky lg:top-6 lg:order-last">{rail}</aside>
      <div className={FOCAL_PANEL}>{children}</div>
    </div>
  );
}

/** Where the talk happens, and with whom. */
export function SceneCard({ setting, children }: { setting: string; children?: ReactNode }) {
  return (
    <div className={cn(PANEL, 'sm:p-5')}>
      <div className="flex items-start gap-3">
        <Drama aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-target" />
        <p className="min-w-0 max-w-[60ch] flex-1">{setting}</p>
      </div>
      {children}
    </div>
  );
}
