/** A ruled message. The icon says that something stands still, so the colour is not alone. */
import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';

import { cn } from '#app/lib/utils';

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
    <div className="border-y py-3.5">
      <div className="flex gap-3">
        <Icon aria-hidden="true" className={cn('mt-0.5 size-5 shrink-0', isWarning && 'text-warning')} />
        <div className="min-w-0 flex-1">
          <p className="font-semibold">{title}</p>
          {body.map((line) => (
            <p key={line} className="mt-1 text-sm text-muted-foreground">
              {line}
            </p>
          ))}
          {children !== undefined && <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">{children}</div>}
        </div>
      </div>
    </div>
  );
}
