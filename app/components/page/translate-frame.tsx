import type { ReactNode } from 'react';

import { buttonVariants } from '#app/components/ui/button';
import { cn } from '#app/lib/utils';

export interface TranslateFrameProps {
  /** A text of the page, by its place in the copy: `translate.placeholder`. */
  textOf: (place: string) => ReactNode;
}

/** The place of a language menu. Which language stands in it is in the store, so the frame names none. */
function PickFrame() {
  return <span className="block h-11 rounded-md border bg-background shadow-xs dark:bg-input/30" />;
}

/**
 * The translate page before it knows the reader: the box with nothing in it. It
 * stands in the static file, and again while the page reads the store, so the box
 * is on the screen from the first paint until it can be used.
 *
 * ONLY WHILE THE PAGE STARTS. The head script marks `<html>` for that time
 * (`data-start`). The page at "/" is also drawn when somebody comes back to it from
 * another tab, and then the store answers in a few milliseconds.
 *
 * NOTHING IN IT CAN BE USED, so it is no control: what somebody typed here would be
 * lost when the page takes over. Every part has the size of the real one.
 */
export function TranslateFrame({ textOf }: TranslateFrameProps) {
  return (
    <div className="mx-auto hidden w-full max-w-2xl flex-col gap-4 in-data-start:flex" aria-busy="true">
      {/* Only a device that was never here has nothing written for sure. The height is the one of the
          texts, so the box below does not move when they arrive a moment later. */}
      <div className="hidden py-1 in-data-[start=first]:block has-[[data-copy]:empty]:min-h-38 sm:has-[[data-copy]:empty]:min-h-24">
        <p className="font-display text-[1.75rem] leading-[1.15] font-semibold tracking-[-0.02em]">
          {textOf('translate.firstHeading')}
        </p>
        <p className="mt-2 text-muted-foreground">{textOf('translate.firstBody')}</p>
      </div>
      <div className="flex flex-col gap-4">
        <div className="grid grid-cols-[1.6fr_auto_1fr] gap-2 sm:grid-cols-[1fr_auto_1fr]">
          <PickFrame />
          <span className="size-11 rounded-md border bg-background shadow-xs dark:bg-input/30" />
          <PickFrame />
        </div>
        <div className="rounded-2xl border bg-card p-5 text-card-foreground shadow-sm">
          <p className="min-h-[3.6rem] text-lg leading-relaxed text-muted-foreground">
            {textOf('translate.placeholder')}
          </p>
          <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <span className="min-w-0 flex-1" />
            <span className={cn(buttonVariants(), 'h-11 px-4')}>{textOf('translate.submit')}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
