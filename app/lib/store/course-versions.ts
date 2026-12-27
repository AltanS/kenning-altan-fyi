/**
 * Own courses in the store: which rows may be written, and which of two versions of a course stays.
 *
 * THE NEWER VERSION WINS, NOT THE NEWER STAMP. A course counts its versions itself, so two devices that hold two
 * of them know which one is newer, whatever their clocks say. The stamp only decides between two rows of the same
 * version, and against a deletion, as it does for every other row. What loses is kept beside it (kept-course.ts).
 *
 * Before the version comes the form (`schema`). A newer app wrote the newer one, and an app that does not know it
 * must never put an old form in its place.
 *
 * The server knows nothing of this and keeps the greater stamp. So the device that finds the newer version under
 * the older stamp raises that stamp and sends the row again.
 */
import { z } from 'zod';

import { OWN_COURSE_KIND } from '#app/lib/own-course/format';
import { courseRowRefusal, type CourseRowFields } from '#app/lib/own-course/course-row';
import { isNewer, type StampRef } from './ports';
import { isLive, mergedRow, takenOver, UNSENT, type AnyRow, type LiveRow, type Merge, type SavedRow } from './saved-row';
import { StoreError } from './store-error';

const versionSchema = z.object({ kind: z.literal(OWN_COURSE_KIND), body: z.object({ schema: z.int(), version: z.int() }) }).transform(({ body }) => body);

/** Above 0: `row` is the newer version of a course. 0: the stamp decides, as for every row that is no course. */
export function versionLead(row: SavedRow<CourseRowFields>, other: SavedRow<CourseRowFields>): number {
  if (!isLive(row) || !isLive(other)) return 0;
  const [mine, theirs] = [row, other].map((each) => versionSchema.safeParse(each).data);
  if (mine === undefined || theirs === undefined) return 0;
  return mine.schema === theirs.schema ? mine.version - theirs.version : mine.schema - theirs.schema;
}

/** Which of two rows with one id is the newer one. */
export function isNewerRow(row: SavedRow<CourseRowFields>, other: SavedRow<CourseRowFields>): boolean {
  const lead = versionLead(row, other);
  return lead === 0 ? isNewer(row, other) : lead > 0;
}

export interface Writing {
  row: LiveRow<CourseRowFields>;
  /** What stands there now. */
  current: SavedRow<CourseRowFields> | undefined;
}

const REFUSALS = {
  invalid: { kind: 'course-invalid', message: 'This is not an own course as this build knows it.' },
  'too-large': { kind: 'course-too-large', message: 'The course is larger than a course may be.' },
} as const;

/** Throws before a course is written that no other device would take. The message says nothing of its content. */
export function assertCourseFits({ row, current }: Writing): void {
  const refusal = courseRowRefusal(row);
  if (refusal !== null) throw new StoreError(REFUSALS[refusal]);
  if (current !== undefined && versionLead(row, current) < 0) {
    throw new StoreError({ kind: 'course-not-newer', message: 'The course is here in a newer version already.' });
  }
}

/** `mergedRow` for rows that can be courses: the row to save, or null when the right one is here already. */
export function mergedCourse(merge: Merge): SavedRow<AnyRow> | null {
  const { incoming, current, from } = merge;
  const lead = current === undefined ? 0 : versionLead(incoming, current);
  if (current === undefined || lead === 0) return mergedRow(merge);
  if (lead > 0) {
    const next = takenOver(merge);
    // The server has this one already. From anywhere else it still has to win there.
    return from === 'server' ? next : above({ row: next, other: current });
  }
  if (from !== 'server') return null;
  // With the greater stamp the row wins on the server as it is, and `mergedRow` knows whether it is sent.
  return isNewer(current, incoming) ? mergedRow(merge) : above({ row: current, other: incoming });
}

/**
 * The row with a stamp that beats the other one, to be sent. It keeps its device, so two devices that raise the
 * same version make the same row.
 */
function above({ row, other }: { row: SavedRow<AnyRow>; other: StampRef }): SavedRow<AnyRow> {
  const next: SavedRow<AnyRow> = { ...row, lamport: Math.max(row.lamport, other.lamport + 1), dirty: UNSENT };
  if (isLive(next)) delete next.refused;
  return next;
}
