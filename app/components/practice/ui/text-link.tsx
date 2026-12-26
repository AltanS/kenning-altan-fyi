import type { ComponentProps } from 'react';

import { cn } from '#app/lib/utils';

/** A quiet action in the text: underlined at rest, and high enough for a thumb. */
export function TextButton({ className, ...props }: ComponentProps<'button'>) {
  return (
    <button
      type="button"
      {...props}
      className={cn(
        'inline-flex min-h-11 items-center gap-1.5 rounded-sm text-left text-sm underline underline-offset-4 outline-none hover:no-underline focus-visible:ring-[3px] focus-visible:ring-ring/50 [&_svg]:size-4 [&_svg]:shrink-0',
        className,
      )}
    />
  );
}
