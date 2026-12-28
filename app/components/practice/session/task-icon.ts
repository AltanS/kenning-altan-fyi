/** The sign of a task, beside its name. */
import {
  ArrowLeftRight,
  BookOpen,
  BookPlus,
  Eye,
  ListOrdered,
  PenLine,
  SquareCheck,
  type LucideIcon,
} from 'lucide-react';

import type { ExerciseItem } from '#app/lib/tutor/types';
import type { Task } from './task';

const OF_ITEM = {
  choose: SquareCheck,
  gap: PenLine,
  form: PenLine,
  order: ListOrdered,
  translate: ArrowLeftRight,
} as const satisfies Record<ExerciseItem['type'], LucideIcon>;

const OF_TASK = {
  rule: BookOpen,
  topic: BookOpen,
  meet: BookPlus,
  flip: Eye,
  recall: PenLine,
} as const satisfies Record<Exclude<Task['kind'], 'exercise'>, LucideIcon>;

export function taskIcon(task: Task): LucideIcon {
  return task.kind === 'exercise' ? OF_ITEM[task.item.type] : OF_TASK[task.kind];
}
