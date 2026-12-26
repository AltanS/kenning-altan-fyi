/** What a screen counts and compares about a course. */
import { OWN_COURSE_BYTES, type OwnCourse, type OwnItem } from '#app/lib/own-course/format';

/** A shared course beside the one on this device. */
export type Here = 'absent' | 'same' | 'older';

/** `local` is the version on this device, or null. A newer one here counts as here. */
export function hereOf({ local, offered }: { local: number | null; offered: number }): Here {
  if (local === null) return 'absent';
  return local < offered ? 'older' : 'same';
}

export interface CourseCounts {
  parts: number;
  items: number;
  talks: number;
}

export function courseCounts({ parts, dialogue }: OwnCourse): CourseCounts {
  return {
    parts: parts.length,
    items: parts.reduce((sum, part) => sum + part.items.length, 0),
    talks: dialogue === null ? 0 : 1,
  };
}

export interface CourseSize {
  /** Rounded up, so a course that is too large never reads as one that fits. */
  size: number;
  isTooLarge: boolean;
}

export function sizeInKb(course: OwnCourse): CourseSize {
  const bytes = new TextEncoder().encode(JSON.stringify(course)).length;
  return { size: Math.ceil(bytes / 1000), isTooLarge: bytes > OWN_COURSE_BYTES };
}

/** What a new version does to the exercises. They are matched by id, as the answers of the learner are. */
export interface ExerciseChanges {
  changed: number;
  added: number;
  removed: number;
}

function itemsOf(course: OwnCourse): Map<string, OwnItem> {
  return new Map(course.parts.flatMap((part) => part.items.map((item) => [item.id, item])));
}

export function exerciseChanges({ from, to }: { from: OwnCourse; to: OwnCourse }): ExerciseChanges {
  const [before, after] = [itemsOf(from), itemsOf(to)];
  const kept = [...after].filter(([id]) => before.has(id));
  return {
    changed: kept.filter(([id, item]) => JSON.stringify(before.get(id)) !== JSON.stringify(item)).length,
    added: after.size - kept.length,
    removed: before.size - kept.length,
  };
}

/** A course that came by copy and paste names no model. */
export const PASTED_MODEL = 'pasted answer';
