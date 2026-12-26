/**
 * Takes one exercise out of a course of the learner's own. The course on this device gets a new version, so the
 * learner's other devices follow. Nothing is sent to anybody else, also when the course is shared.
 */
import type { OwnCourse, OwnPart } from '#app/lib/own-course/format';
import { ITEMS_PER_PART } from '#app/lib/own-course/format';
import type { Shelf } from '#app/lib/own-course/shelf';

export interface ExerciseOnShelf {
  courseId: string;
  partId: string;
  /** The id inside the course. */
  itemId: string;
}

export type TakenOut =
  /** The way back puts it where it was, in one more version. */
  | { isOut: true; putBack: () => Promise<void> }
  /** The part has no exercise to spare, or the exercise is gone already. */
  | { isOut: false };

/** The id inside the course: `toUnit` puts the id of the course before it. */
export function itemIdOf(exerciseId: string): string {
  return exerciseId.split(':').at(-1) ?? exerciseId;
}

/** `solved` is what the change does to the count of exercises that the second model has solved. */
function withItems({ course, items }: { course: OwnCourse; items: OwnPart['items'] }, partId: string, solved: number) {
  const { checked } = course;
  const solvedBlind = checked.solvedBlind + solved;
  const parts = course.parts.map((part) => (part.id === partId ? { ...part, items } : part));
  return { ...course, version: course.version + 1, parts, checked: { ...checked, solvedBlind } };
}

export async function takeOut(
  shelf: Pick<Shelf, 'get' | 'replace'>,
  { courseId, partId, itemId }: ExerciseOnShelf,
): Promise<TakenOut> {
  const partNow = async () => {
    const course = (await shelf.get(courseId))?.course;
    const part = course?.parts.find((candidate) => candidate.id === partId);
    return course === undefined || part === undefined ? null : { course, items: part.items };
  };
  const here = await partNow();
  const at = here?.items.findIndex((item) => item.id === itemId) ?? -1;
  const item = here?.items[at];
  if (here === null || item === undefined || here.items.length <= ITEMS_PER_PART.min) return { isOut: false };
  // The course does not say which ones were solved, so it never claims one too many.
  const solved = Math.min(1, here.course.checked.solvedBlind);
  await shelf.replace({
    course: withItems({ course: here.course, items: here.items.toSpliced(at, 1) }, partId, -solved),
  });
  return {
    isOut: true,
    putBack: async () => {
      const now = await partNow();
      // The course was deleted, or the part has been written again since.
      if (now === null || now.items.length >= ITEMS_PER_PART.max || now.items.some(({ id }) => id === itemId)) return;
      await shelf.replace({
        course: withItems({ course: now.course, items: now.items.toSpliced(at, 0, item) }, partId, solved),
      });
    },
  };
}
