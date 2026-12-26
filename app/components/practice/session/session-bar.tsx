import type { ReactNode, RefObject } from 'react';
import { ArrowLeft, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { Link } from '#app/components/link';
import { Button } from '#app/components/ui/button';

export interface SessionBarProps {
  /** Lines that are written. */
  done: number;
  total: number;
  /** null at the end: then the bar leads back to Practice. */
  onStop: (() => void) | null;
  /** For who has to know how much of the screen the bar takes. */
  barRef?: RefObject<HTMLElement | null>;
}

/**
 * The way out, how far the page is, and nothing else. It takes back the padding of the page frame,
 * so its line runs from edge to edge.
 */
export function SessionBar({ done, total, onStop, barRef }: SessionBarProps): ReactNode {
  const { t } = useTranslation('session');
  const at = Math.min(done + 1, total);
  return (
    <header ref={barRef} className="sticky top-0 z-20 -mx-4 -mt-3 bg-background md:-mx-6 md:-mt-6">
      <div className="px-4 md:px-6">
        <div className="mx-auto flex h-13 max-w-[44rem] items-center justify-between">
          {onStop === null ?
            <Button asChild variant="ghost" className="-ml-3 h-11">
              <Link to="/practice">
                <ArrowLeft aria-hidden="true" />
                {t('back')}
              </Link>
            </Button>
          : <Button type="button" variant="ghost" className="-ml-3 h-11" onClick={onStop}>
              <X aria-hidden="true" />
              {t('stop')}
            </Button>
          }
          {onStop !== null && total > 0 && (
            <span className="text-sm text-muted-foreground tabular-nums">
              <span aria-hidden="true">{t('progress', { done: at, total })}</span>
              <span className="sr-only">{t('progressLabel', { done: at, total })}</span>
            </span>
          )}
        </div>
      </div>
      <div aria-hidden="true" className="h-0.5 bg-border">
        <div
          className="h-full bg-brand-ink motion-safe:transition-[width]"
          style={{ width: `${total === 0 ? 0 : (Math.min(done, total) / total) * 100}%` }}
        />
      </div>
    </header>
  );
}
