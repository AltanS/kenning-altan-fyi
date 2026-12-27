/** The one thing to do with a shared course: add it, take the new version, or open it. */
import { useState } from 'react';
import { Check, RefreshCw } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import { Link } from '#app/components/link';
import { Button } from '#app/components/ui/button';
import { useEffectiveUserId } from '#app/hooks/use-effective-user-id';
import { originOfOwn, type CourseOrigin } from '#app/lib/own-course/course-row';
import { coursesClient } from '#app/lib/shared-courses/client';
import type { OwnCourse } from '#app/lib/own-course/format';
import type { Shelf, ShelfCourse } from '#app/lib/own-course/shelf';
import { exerciseChanges, hereOf } from '#app/lib/shared-courses/course-facts';
import { madeCoursePath } from '#app/lib/own-course/addresses';
import { reportError } from '#app/lib/report-error';
import { useShelf } from './hooks';
import { MAIN_BUTTON } from './parts';

export interface Taking {
  shelf: Shelf;
  course: OwnCourse;
  here: ShelfCourse | null;
  /** The account that reads this shared it itself. */
  isOwn: boolean;
}

/**
 * Puts the course on the shelf, or in the place of the older one here. A course here from elsewhere keeps its origin.
 * A course that the reader shared comes back as their own, so they can go on with it.
 */
export async function takeCourse({ shelf, course, here, isOwn }: Taking): Promise<void> {
  const origin: CourseOrigin = isOwn ? originOfOwn(course) : { from: 'community', version: course.version };
  if (here === null) {
    await shelf.save({ course, origin });
    return;
  }
  await shelf.replace({ course, ...(here.origin.from === 'community' && { origin }) });
}

/** Throws when the server cannot say: a course of the reader's own must not be saved as one of somebody else. */
async function isSharedBy(userId: number, courseId: string): Promise<boolean> {
  const answer = await coursesClient.mine({ userId });
  if (!answer.ok) throw new Error(`Could not ask whose course this is: ${answer.problem}`);
  return answer.value.some(({ id }) => id === courseId);
}

export function AddAction({ course, here }: { course: OwnCourse; here: ShelfCourse | null }) {
  const { t } = useTranslation('shared');
  const shelf = useShelf();
  const userId = useEffectiveUserId();
  const [isBusy, setIsBusy] = useState(false);
  const standing = hereOf({ local: here?.course.version ?? null, offered: course.version });

  async function take(): Promise<void> {
    setIsBusy(true);
    try {
      const isOwn = userId !== null && (await isSharedBy(userId, course.id));
      await takeCourse({ shelf, course, here, isOwn });
      toast(t('added'));
    } catch (cause) {
      reportError(cause, { operation: 'shared-course', step: 'add' });
      toast(t('addFailed'));
    } finally {
      setIsBusy(false);
    }
  }

  const open = (
    <Link to={madeCoursePath(course.id)}>{t('open')}</Link>
  );
  return (
    <div className="mt-5 border-b border-foreground pb-6">
      {standing === 'older' && here !== null && (
        <div className="mb-4 grid grid-cols-[1.25rem_1fr] gap-x-3 border-y py-3.5">
          <RefreshCw aria-hidden="true" className="mt-0.5 size-4" />
          <div className="text-sm">
            <p className="font-semibold">{t('updateTitle')}</p>
            <p className="mt-1 text-muted-foreground">{t('updateBody', { ...exerciseChanges({ from: here.course, to: course }) })}</p>
          </div>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        {standing === 'absent' && (
          <Button className={MAIN_BUTTON} pending={isBusy} onClick={() => void take()}>
            {t('add')}
          </Button>
        )}
        {standing === 'older' && (
          <>
            <Button className={MAIN_BUTTON} pending={isBusy} onClick={() => void take()}>
              {t('updateTake')}
            </Button>
            <Button asChild variant="outline" className={MAIN_BUTTON}>
              {open}
            </Button>
          </>
        )}
        {standing === 'same' && (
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
        {standing === 'absent' && <p className="text-sm text-muted-foreground">{t('privacy')}</p>}
      </div>
    </div>
  );
}
