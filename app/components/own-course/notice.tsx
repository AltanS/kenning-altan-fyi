/** A message in a box. The icon and the line say what kind it is, so the colour is not alone. */
import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';

import { cn } from '#app/lib/utils';
import { BOX, INK, type Tone } from './tones';

export interface NoticeProps {
  icon: LucideIcon;
  tone: Tone;
  title: string;
  body: readonly string[];
  children?: ReactNode;
}

export function Notice({ icon: Icon, tone, title, body, children }: NoticeProps) {
  return (
    <div className={cn('rounded-xl p-4 shadow-xs sm:p-5', BOX[tone])}>
      <div className="flex gap-3">
        <Icon aria-hidden="true" className={cn('mt-0.5 size-5 shrink-0', INK[tone])} />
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
