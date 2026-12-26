import type { ComponentProps } from 'react';

import { Button } from '#app/components/ui/button';
import { cn } from '#app/lib/utils';

/** A quiet action that reads as a link, with a full 44 px to tap. */
export function QuietButton({ className, ...props }: ComponentProps<typeof Button>) {
  return <Button type="button" variant="link" className={cn('h-11 px-0 font-normal', className)} {...props} />;
}
