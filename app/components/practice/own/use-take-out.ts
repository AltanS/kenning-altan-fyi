import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import { ITEMS_PER_PART } from '#app/lib/own-course/format';
import { createShelf } from '#app/lib/own-course/shelf';
import { reportError } from '#app/lib/report-error';
import { useStore } from '#app/lib/store/use-live';
import { takeOut, type ExerciseOnShelf, type TakenOut } from './take-out';

/**
 * "This exercise is wrong", in the lesson and on the page of the part: takes it out of the course, and says what
 * happened. `undoHide` belongs to the mark in the review log, which was written before.
 */
export function useTakeOut(): (exercise: ExerciseOnShelf, undoHide: () => void) => Promise<void> {
  const { t } = useTranslation('session');
  const store = useStore();

  return async (exercise, undoHide) => {
    const say = (text: string, undo: () => void): void =>
      void toast(text, { action: { label: t('undo'), onClick: undo } });
    let taken: TakenOut;
    try {
      taken = await takeOut(createShelf({ store }), exercise);
    } catch (cause) {
      reportError(cause, { operation: 'take-exercise-out' });
      // The mark stands, so it does not come back. It is still in the course.
      say(t('hideToast'), undoHide);
      return;
    }
    if (!taken.isOut) return say(t('takeOutLast', { min: ITEMS_PER_PART.min }), undoHide);
    const { putBack } = taken;
    say(t('takenOut'), () => {
      undoHide();
      putBack().catch((cause: Error) => reportError(cause, { operation: 'put-exercise-back' }));
    });
  };
}
