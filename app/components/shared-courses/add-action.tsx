/** The one thing to do with a shared course: add it, take the new version, or open it. */
import { useState } from 'react';
import { CircleCheck, Info, RefreshCw } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import { Link } from '#app/components/link';
import { FOCAL_PANEL } from '#app/components/own-course/panel';
import { BOX, INK } from '#app/components/own-course/tones';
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

/** As wide as the column, which is narrow on a wide screen. Between the two it is as wide as its text. */
const ACTION = 'h-11 w-full whitespace-normal sm:max-lg:w-auto sm:max-lg:px-5';
const STATE = 'mb-4 flex gap-2.5 rounded-lg px-3 py-2.5 text-sm';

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
    <div className={cn('p-4 sm:p-5', FOCAL_PANEL)}>
      {standing.kind === 'older' && (
        <div className={cn(STATE, BOX.target)}>
          <RefreshCw aria-hidden="true" className={cn('mt-0.5 size-4 shrink-0', INK.target)} />
          <div className="min-w-0 max-w-[60ch] tabular-nums">
            <p className="font-semibold">{t('updateTitle')}</p>
            <p className="mt-1">{t('updateBody', { ...exerciseChanges({ from: standing.local.course, to: course }) })}</p>
          </div>
        </div>
      )}
      {standing.kind === 'other' && (
        <div className={cn(STATE, BOX.neutral)}>
          <Info aria-hidden="true" className={cn('mt-0.5 size-4 shrink-0', INK.neutral)} />
          <p className="min-w-0 max-w-[60ch]">{t('otherHere')}</p>
        </div>
      )}
      {standing.kind === 'here' && (
        <div className={cn(STATE, BOX.success)}>
          <CircleCheck aria-hidden="true" className={cn('mt-0.5 size-4 shrink-0', INK.success)} />
          <p className="min-w-0 font-medium">{t('here')}</p>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {isNew && (
          <Button className={ACTION} pending={isBusy} onClick={() => void take()}>
            {t('add')}
          </Button>
        )}
        {standing.kind === 'older' && (
          <>
            <Button className={ACTION} pending={isBusy} onClick={() => void take()}>
              {t('updateTake')}
            </Button>
            <Button asChild variant="outline" className={ACTION}>
              {open}
            </Button>
          </>
        )}
        {standing.kind === 'here' && (
          <Button asChild className={ACTION}>
            {open}
          </Button>
        )}
      </div>
      {isNew && <p className="mt-3 text-xs text-muted-foreground">{t('privacy')}</p>}
    </div>
  );
}
