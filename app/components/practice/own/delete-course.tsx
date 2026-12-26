import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { toast } from 'sonner';

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '#app/components/ui/alert-dialog';
import { Button } from '#app/components/ui/button';
import { createShelf, type ShelfCourse } from '#app/lib/own-course/shelf';
import { reportError } from '#app/lib/report-error';
import { COURSE_LICENCE } from '#app/lib/shared-courses/contract';
import { useStore } from '#app/lib/store/use-live';
import { CourseRow, ROW_BUTTON } from './course-row';

/** The answers of the learner stay in the log, as with everything that is deleted, so no text here says otherwise. */
export function DeleteCourse({ own: { course, origin } }: { own: ShelfCourse }) {
  const { t } = useTranslation('own');
  const store = useStore();
  const navigate = useNavigate();
  const [isAsking, setIsAsking] = useState(false);

  const remove = async (): Promise<void> => {
    // First, or this page would say for a moment that the course is not here.
    await navigate('/practice', { replace: true });
    try {
      await createShelf({ store }).remove(course.id);
      toast(t('deleted'));
    } catch (cause) {
      reportError(cause, { operation: 'delete-own-course' });
      toast.error(t('deleteFailed'));
    }
  };

  return (
    <CourseRow title={t('delete')} hint={t('deleteHint')}>
      <Button type="button" variant="outline" className={ROW_BUTTON} onClick={() => setIsAsking(true)}>
        {t('deleteAction')}
      </Button>
      <AlertDialog open={isAsking} onOpenChange={setIsAsking}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('deleteTitle')}</AlertDialogTitle>
            <AlertDialogDescription>
              {t(origin.from === 'made' ? 'deleteMade' : 'deleteBody')}
              {COURSE_LICENCE !== null && origin.from !== 'community' && ` ${t('deleteShared')}`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="h-11">{t('keep')}</AlertDialogCancel>
            <AlertDialogAction className="h-11" onClick={() => void remove()}>
              {t('deleteAction')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </CourseRow>
  );
}
