import { useTranslation } from 'react-i18next';

import { asShared } from '#app/lib/own-course/copy';
import type { ShelfCourse } from '#app/lib/own-course/shelf';
import { ownPartOf } from '#app/lib/tutor/plan/item-key';
import { TextButton } from '../ui/text-link';
import type { ExerciseTask } from '../session/task';
import { isByOthers } from './own-courses';
import { ReportButton } from './report-exercise';
import { itemIdOf } from './take-out';
import { useTakeOut } from './use-take-out';

export interface OwnExerciseNoteProps {
  own: ShelfCourse;
  task: ExerciseTask;
  /** Hides it from practice and goes on with the next line. Returns the way back. */
  hide: () => () => void;
}

/** What a learner can do about an exercise that a model wrote. It stands under every verdict, also a good one. */
export function OwnExerciseNote({ own, task, hide }: OwnExerciseNoteProps) {
  const { t } = useTranslation('session');
  const takeOut = useTakeOut();
  const { course } = own;
  const itemId = itemIdOf(task.item.id);
  const partId = task.unit === null ? undefined : ownPartOf(task.unit.id)?.partId;
  const part = course.parts.find(({ id }) => id === partId);
  const exercise = part?.items.find(({ id }) => id === itemId);
  if (part === undefined || exercise === undefined) return null;
  if (isByOthers(own)) return <ReportButton course={asShared(course)} exercise={exercise} />;
  return (
    <TextButton onClick={() => void takeOut({ courseId: course.id, partId: part.id, itemId }, hide())}>
      {t('exerciseWrong')}
    </TextButton>
  );
}
