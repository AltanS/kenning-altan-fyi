import type { ReactNode, RefObject } from 'react';
import { ArrowLeft, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { Link } from '#app/components/link';
import { Button } from '#app/components/ui/button';
import { cn } from '#app/lib/utils';
import type { Segment, SegmentState } from './progress-segments';

/** Stripes for a miss and a ring for now, so the bar can be read without its colours. */
const SEGMENTS = {
  right: 'bg-success',
  missed: 'bg-miss-striped border border-miss',
  done: 'bg-success/45',
  current: 'bg-primary ring-2 ring-primary/30',
  open: 'border bg-muted',
} as const satisfies Record<SegmentState, string>;

export interface SessionBarProps {
  segments: readonly Segment[];
  /** null at the end: then the bar leads back to Practice. */
  onStop: (() => void) | null;
  /** The part of Practice where the session was opened. */
  backTo: string;
  /** For who has to know how much of the screen the bar takes. */
  barRef?: RefObject<HTMLElement | null>;
}

/**
 * The way out, how far the page is, and nothing else. It takes back the padding of the page frame,
 * so its line runs from edge to edge.
 */
export function SessionBar({ segments, onStop, backTo, barRef }: SessionBarProps): ReactNode {
  const { t } = useTranslation('session');
  const total = segments.length;
  const current = segments.findIndex(({ state }) => state === 'current');
  const at = current < 0 ? total : current + 1;
  return (
    <header
      ref={barRef}
      className="sticky top-0 z-20 -mx-4 -mt-3 border-b bg-background px-4 md:-mx-6 md:-mt-6 md:px-6"
    >
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-5 pt-1 pb-3 sm:min-h-15 sm:flex-nowrap sm:py-2">
        {onStop === null ?
          <Button asChild variant="ghost" className="-ml-3 h-11">
            <Link to={backTo}>
              <ArrowLeft aria-hidden="true" />
              {t('back')}
            </Link>
          </Button>
        : <Button type="button" variant="ghost" className="-ml-3 h-11" onClick={onStop}>
            <X aria-hidden="true" />
            {t('stop')}
          </Button>
        }
        {total > 0 && (
          <>
            {onStop !== null && (
              <span className="ml-auto text-sm font-semibold text-muted-foreground tabular-nums sm:order-last sm:ml-0">
                <span aria-hidden="true">{t('progress', { done: at, total })}</span>
                <span className="sr-only">{t('progressLabel', { done: at, total })}</span>
              </span>
            )}
            <div aria-hidden="true" className="flex w-full min-w-0 gap-1 sm:flex-1 sm:gap-1.5">
              {segments.map(({ id, state }) => (
                <span key={id} className={cn('h-2 min-w-0 flex-1 rounded-full', SEGMENTS[state])} />
              ))}
            </div>
          </>
        )}
      </div>
    </header>
  );
}
