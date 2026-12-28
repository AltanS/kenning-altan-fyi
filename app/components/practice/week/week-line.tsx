/** Once a week, one card beside the plan: what was hard in the last seven days. */
import { useRef, useState } from 'react';
import { ArrowRight, CalendarDays, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { Link } from '#app/components/link';
import { Button } from '#app/components/ui/button';
import { reportError } from '#app/lib/report-error';
import { useStore } from '#app/lib/store/use-live';
import { cn } from '#app/lib/utils';
import { PANEL } from '../ui/panel';
import { WEEK_PATH } from './paths';
import type { Week } from './week-topics';

export function WeekLine({ week }: { week: Week }) {
  const { t } = useTranslation('tutor');
  const { kv } = useStore();
  const [isClosed, setClosed] = useState(false);
  const placeRef = useRef<HTMLDivElement>(null);

  function close(): void {
    setClosed(true);
    // The button goes away under the finger, and a keyboard stays where it was.
    placeRef.current?.focus({ preventScroll: true });
    kv.set('weekLessonClosed', week.week).catch((cause: Error) => reportError(cause, { operation: 'close-week' }));
  }

  return (
    <div ref={placeRef} tabIndex={-1} className="outline-none">
      {!isClosed && (
        <section className={cn(PANEL, 'sm:p-5')}>
          <div className="flex items-start gap-2.5">
            <CalendarDays aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-target" />
            <h2 className="min-w-0 flex-1 font-display text-lg leading-snug font-semibold tracking-tight">
              {t('week.title')}
            </h2>
            <Button
              type="button"
              variant="ghost"
              className="-mt-2.5 -mr-2.5 size-11 px-0"
              aria-label={t('week.close')}
              onClick={close}
            >
              <X aria-hidden="true" />
            </Button>
          </div>
          <p className="text-sm text-muted-foreground tabular-nums">{t('week.line', { count: week.topics.length })}</p>
          <Button asChild variant="outline" className="mt-3 h-11 w-full">
            <Link to={WEEK_PATH}>
              {t('week.start')}
              <ArrowRight aria-hidden="true" />
            </Link>
          </Button>
        </section>
      )}
    </div>
  );
}
