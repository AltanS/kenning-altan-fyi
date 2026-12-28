/** The one thing to do with a shared course: add it, take the new version, or open it. */
import { useState } from 'react';
import { Check, RefreshCw } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import { Link } from '#app/components/link';
import { PANEL } from '#app/components/own-course/panel';
import { Button } from '#app/components/ui/button';
import { useEffectiveUserId } from '#app/hooks/use-effective-user-id';
import { coursesClient } from '#app/lib/shared-courses/client';
import type { OwnCourse } from '#app/lib/own-course/format';
import { exerciseChanges } from '#app/lib/shared-courses/course-facts';
import { takeCourse, type Standing } from '#app/lib/shared-courses/standing';
import { madeCoursePath } from '#app/lib/own-course/addresses';
import { reportError } from '#app/lib/report-error';
import { cn } from '#app/lib/utils';
import { useShelf } from './hooks';
import { MAIN_BUTTON } from './parts';

/** Throws when the server cannot say: a course of the reader's own must not be saved as one of somebody else. */
async function isSharedBy(userId: number, courseId: string): Promise<boolean> {
  const answer = await coursesClient.mine({ userId });
  if (!answer.ok) throw new Error(`Could not ask whose course this is: ${answer.problem}`);
  return answer.value.some(({ id }) => id === courseId);
}

export function AddAction({ course, standing }: { course: OwnCourse; standing: Standing }) {
  const { t } = useTranslation('shared');
  const shelf = useShelf();
  const userId = useEffectiveUserId();
  const [isBusy, setIsBusy] = useState(false);
  const isNew = standing.kind === 'absent' || standing.kind === 'other';

  async function take(): Promise<void> {
    setIsBusy(true);
    try {
      const isOwn = userId !== null && (await isSharedBy(userId, course.id));
      const saved = await takeCourse({ shelf, course, standing, isOwn });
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
    <div className={cn('mt-6 p-4', PANEL)}>
      {standing.kind === 'older' && (
        <div className="mb-4 flex gap-3">
          <RefreshCw aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
          <div className="min-w-0 max-w-[60ch] text-sm tabular-nums">
            <p className="text-base leading-6 font-semibold">{t('updateTitle')}</p>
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
        {isNew && <p className="min-w-0 text-xs text-muted-foreground sm:flex-1">{t('privacy')}</p>}
      </div>
    </div>
  );
}
