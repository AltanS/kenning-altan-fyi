import { useTranslation } from 'react-i18next';

import { asShared } from '#app/lib/own-course/copy';
import type { OwnPart } from '#app/lib/own-course/format';
import type { ShelfCourse } from '#app/lib/own-course/shelf';
import { ownPartOf } from '#app/lib/tutor/plan/item-key';
import { TextButton } from '../ui/text-link';
import type { ExerciseTask, Task } from '../session/task';
import { isByOthers } from './own-courses';
import { ReportButton } from './report-exercise';
import { itemIdOf } from './take-out';
import { useTakeOut } from './use-take-out';

interface FoundExercise {
  part: OwnPart;
  exercise: OwnPart['items'][number];
}

/** The exercise as it stands in the course. null when it is not there any more. */
function exerciseIn({ course }: ShelfCourse, task: ExerciseTask): FoundExercise | null {
  const partId = task.unit === null ? undefined : ownPartOf(task.unit.id)?.partId;
  const part = course.parts.find(({ id }) => id === partId);
  const exercise = part?.items.find(({ id }) => id === itemIdOf(task.item.id));
  return part === undefined || exercise === undefined ? null : { part, exercise };
}

export interface OwnTakeOut {
  own: ShelfCourse | null;
  task: Task;
  /** Hides it from practice and goes on with the next line. Returns the way back. */
  hide: () => () => void;
}

/** Takes an exercise out of a course that the learner has made. null where there is no such course behind the line. */
export function useOwnTakeOut({ own, task, hide }: OwnTakeOut): (() => void) | null {
  const takeOut = useTakeOut();
  if (own === null || isByOthers(own) || task.kind !== 'exercise') return null;
  const found = exerciseIn(own, task);
  if (found === null) return null;
  return () => void takeOut({ courseId: own.course.id, partId: found.part.id, itemId: found.exercise.id }, hide());
}

export interface OwnExerciseNoteProps {
  own: ShelfCourse;
  task: ExerciseTask;
  /** null in a course by somebody else, which is never changed here. */
  onTakeOut: (() => void) | null;
}

/** What a learner can do about an exercise that a model wrote. It stands under every verdict, also a good one. */
export function OwnExerciseNote({ own, task, onTakeOut }: OwnExerciseNoteProps) {
  const { t } = useTranslation('session');
  const found = exerciseIn(own, task);
  if (found === null) return null;
  if (onTakeOut === null) return <ReportButton course={asShared(own.course)} exercise={found.exercise} />;
  return <TextButton onClick={onTakeOut}>{t('exerciseWrong')}</TextButton>;
}
