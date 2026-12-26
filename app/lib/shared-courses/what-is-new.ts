/** What a version of a course has that the version before it did not, so that the owner need not read all of it again. */
import type { OwnCourse, OwnItem, OwnPart } from '#app/lib/own-course/format';

export interface CourseNews {
  /** The parts with another rule, mistake or word. */
  parts: string[];
  exercises: string[];
  isDialogueNew: boolean;
}

/** An exercise that only got another number is not new. Its text is the same, and somebody has read it. */
export function whatIsNew({ now, before }: { now: OwnCourse; before: OwnCourse }): CourseNews {
  const knownParts = new Set(before.parts.map(textOfPart));
  const knownExercises = new Set(before.parts.flatMap((part) => part.items.map(textOfItem)));
  const items = now.parts.flatMap((part) => part.items);
  return {
    parts: now.parts.filter((part) => !knownParts.has(textOfPart(part))).map((part) => part.id),
    exercises: items.filter((item) => !knownExercises.has(textOfItem(item))).map((item) => item.id),
    isDialogueNew: now.dialogue !== null && JSON.stringify(now.dialogue) !== JSON.stringify(before.dialogue),
  };
}

/** What has a report is shown too, even when it is not new. */
export function withReported(news: CourseNews, reports: readonly { exerciseId: string | null }[]): CourseNews {
  return { ...news, exercises: [...news.exercises, ...reports.flatMap(({ exerciseId }) => exerciseId ?? [])] };
}

/** Everything of a part but its exercises. */
function textOfPart({ id: _id, items: _items, ...rest }: OwnPart): string {
  return JSON.stringify(rest);
}

function textOfItem({ id: _id, ...rest }: OwnItem): string {
  return JSON.stringify(rest);
}
