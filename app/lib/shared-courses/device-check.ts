/**
 * What a course from the community must pass before this device takes it: the size and the schema of format.ts,
 * then what the maker of a course checks on the device. The server has checked the same, and this code does not
 * rely on that.
 */
import type { JsonValue } from '#app/lib/json';
import { faultsOf, toExercise } from '#app/lib/own-course/check';
import { readCourse } from '#app/lib/own-course/course-row';
import type { ItemDraft } from '#app/lib/own-course/draft';
import type { OwnCourse, OwnItem, OwnPart } from '#app/lib/own-course/format';

/** `bad-course`: it must not be put on the shelf. `newer-app`: only a newer version of the app can read it. */
export type SharedRefusal = 'bad-course' | 'newer-app';

export function readSharedCourse(sent: JsonValue): { ok: true; course: OwnCourse } | { ok: false; problem: SharedRefusal } {
  const read = readCourse(sent);
  if (read.ok) return passesExercises(read.course) ? read : { ok: false, problem: 'bad-course' };
  return { ok: false, problem: read.refusal === 'newer-app' ? 'newer-app' : 'bad-course' };
}

function passesExercises({ parts, lang, explainIn }: OwnCourse): boolean {
  return parts.every((part) => part.items.every((item) => isSound({ part, item, lang, explainIn })));
}

interface Checked extends Pick<OwnCourse, 'lang' | 'explainIn'> {
  part: OwnPart;
  item: OwnItem;
}

function isSound({ part, item, lang, explainIn }: Checked): boolean {
  try {
    const exercise = toExercise({ id: item.id, item: toDraft(item), explainIn });
    return faultsOf({ exercise, lang, mistakes: part.mistakes.map((mistake) => mistake.id) }).length === 0;
  } catch {
    // The checker throws for an answer that stands for too many texts.
    return false;
  }
}

/** A stored "choose" has a list with one answer, what the checker takes has the answer itself. */
function toDraft(item: OwnItem): ItemDraft {
  if (item.type !== 'choose') return item;
  const [answer = ''] = item.answers;
  const { type, sentence, hint, before, situation, meaning, wrong, other, why } = item;
  return { type, sentence, hint, before, situation, meaning, wrong, other, why, answer };
}
