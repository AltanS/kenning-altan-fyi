/** One step of a run: the work at the left, the wish and what goes with the step at the right. */
import type { ReactNode } from 'react';

import type { RunView } from '#app/lib/own-course/worker/protocol';
import { cn } from '#app/lib/utils';
import { SPLIT } from './panel';
import { WishLine } from './wish-line';

export interface RunFrameProps {
  run: Pick<RunView, 'wish'>;
  /** Below the wish on a wide screen, and at the end of the page on a phone. */
  aside: ReactNode;
  children: ReactNode;
}

/**
 * On a phone the box of the right column is not there (`contents`), so the wish stands above the work and the rest of
 * that column below it.
 */
export function RunFrame({ run, aside, children }: RunFrameProps) {
  return (
    <div className={cn('mt-6', SPLIT)}>
      <div className="contents lg:sticky lg:top-6 lg:order-last lg:grid lg:grid-cols-[minmax(0,1fr)] lg:gap-4">
        <WishLine text={run.wish.request} />
        <div className="grid grid-cols-[minmax(0,1fr)] gap-4 max-lg:order-last">{aside}</div>
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-5">{children}</div>
    </div>
  );
}
