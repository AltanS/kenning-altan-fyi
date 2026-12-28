/** A message in a panel. The icon says that something stands still, so the colour is not alone. */
import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';

import { cn } from '#app/lib/utils';
import { PANEL } from './panel';

export function Notice({
  icon: Icon,
  title,
  body,
  isWarning = false,
  children,
}: {
  icon: LucideIcon;
  title: string;
  body: readonly string[];
  isWarning?: boolean;
  children?: ReactNode;
}) {
  return (
    <div className={cn(PANEL, 'p-4')}>
      <div className="flex gap-3">
        <Icon aria-hidden="true" className={cn('mt-0.5 size-5 shrink-0', isWarning && 'text-warning')} />
        <div className="min-w-0 flex-1">
          <p className="font-semibold break-words">{title}</p>
          {body.map((line) => (
            <p key={line} className="mt-1 max-w-[60ch] text-sm text-muted-foreground">
              {line}
            </p>
          ))}
        </div>
      </div>
      {/* On a phone the buttons take the whole width, and above that they line up with the text. */}
      {children !== undefined && <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 sm:pl-8">{children}</div>}
    </div>
  );
}
