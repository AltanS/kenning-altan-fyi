/** Once a week, one line in the plan: what was hard in the last seven days. */
import { useRef, useState } from 'react';
import { CalendarDays, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { Link } from '#app/components/link';
import { Button } from '#app/components/ui/button';
import { reportError } from '#app/lib/report-error';
import { useStore } from '#app/lib/store/use-live';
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
        <div className="flex items-center gap-2 border-b py-1">
          <Link to={WEEK_PATH} className="group flex min-h-11 min-w-0 flex-1 items-center gap-2.5">
            <CalendarDays aria-hidden="true" className="size-4 shrink-0" />
            <span className="min-w-0 underline underline-offset-4 group-hover:no-underline">
              {t('week.line', { count: week.topics.length })}
            </span>
          </Link>
          <Button
            type="button"
            variant="ghost"
            className="-mr-3 size-11 px-0"
            aria-label={t('week.close')}
            onClick={close}
          >
            <X aria-hidden="true" />
          </Button>
        </div>
      )}
    </div>
  );
}
