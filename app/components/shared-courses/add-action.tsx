/** The one thing to do with a shared course: add it, take the new version, or open it. */
import { useState } from 'react';
import { Check, RefreshCw } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import { Link } from '#app/components/link';
import { Button } from '#app/components/ui/button';
import type { OwnCourse } from '#app/lib/own-course/format';
import { exerciseChanges } from '#app/lib/shared-courses/course-facts';
import { takeCourse, type Standing } from '#app/lib/shared-courses/standing';
import { madeCoursePath } from '#app/lib/own-course/addresses';
import { reportError } from '#app/lib/report-error';
import { useShelf } from './hooks';
import { MAIN_BUTTON } from './parts';

export function AddAction({ course, standing }: { course: OwnCourse; standing: Standing }) {
  const { t } = useTranslation('shared');
  const shelf = useShelf();
  const [isBusy, setIsBusy] = useState(false);
  const isNew = standing.kind === 'absent' || standing.kind === 'other';

  async function take(): Promise<void> {
    setIsBusy(true);
    try {
      const saved = await takeCourse({ shelf, course, standing });
      toast(t(saved === 'added-as-copy' ? 'addedCopy' : 'added'));
    } catch (cause) {
      reportError(cause, { operation: 'shared-course', step: 'add' });
      toast(t('addFailed'));
    } finally {
      setIsBusy(false);
    }
  }

  const open = (
    <Link to={madeCoursePath(standing.kind === 'here' ? standing.id : course.id)}>{t('open')}</Link>
  );
  return (
    <div className="mt-5 border-b border-foreground pb-6">
      {standing.kind === 'older' && (
        <div className="mb-4 grid grid-cols-[1.25rem_1fr] gap-x-3 border-y py-3.5">
          <RefreshCw aria-hidden="true" className="mt-0.5 size-4" />
          <div className="text-sm">
            <p className="font-semibold">{t('updateTitle')}</p>
            <p className="mt-1 text-muted-foreground">{t('updateBody', { ...exerciseChanges({ from: standing.local.course, to: course }) })}</p>
          </div>
        </div>
      )}
      {standing.kind === 'other' && <p className="mb-4 max-w-[60ch] text-sm">{t('otherHere')}</p>}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        {isNew && (
          <Button className={MAIN_BUTTON} pending={isBusy} onClick={() => void take()}>
            {t('add')}
          </Button>
        )}
        {standing.kind === 'older' && (
          <>
            <Button className={MAIN_BUTTON} pending={isBusy} onClick={() => void take()}>
              {t('updateTake')}
            </Button>
            <Button asChild variant="outline" className={MAIN_BUTTON}>
              {open}
            </Button>
          </>
        )}
        {standing.kind === 'here' && (
          <>
            <Button asChild className="h-11 flex-1 sm:flex-none sm:px-5">
              {open}
            </Button>
            <span className="flex items-center gap-2 text-sm text-muted-foreground">
              <Check aria-hidden="true" className="size-4 text-success" />
              {t('here')}
            </span>
          </>
        )}
        {isNew && <p className="text-sm text-muted-foreground">{t('privacy')}</p>}
      </div>
    </div>
  );
}
