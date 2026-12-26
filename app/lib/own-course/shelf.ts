/**
 * The own courses on this device, for the screens. Nobody else writes such a row.
 *
 * One course is one row of `documents`, so it syncs, is in the export file and is erased like everything else.
 * The store judges it again when it is written (app/lib/store/course-versions.ts). A course that is no course,
 * or that is too large, throws a `StoreError` of kind 'course-invalid' or 'course-too-large'.
 *
 * THE ANSWERS OF THE LEARNER ARE NOT IN HERE. They are in the review log, under the id of the course and of the
 * part. So a new version keeps the calendar of every part that it still has, and a course that was removed and
 * comes back has its calendar again.
 */
import type { Lang } from '#app/lib/lang';
import type { DocumentRow, Store, Stored } from '#app/lib/store/ports';
import { StoreError } from '#app/lib/store/store-error';
import type { CoursePack } from '#app/lib/tutor/types';
import { courseOriginSchema, courseRowId, readCourse, type CourseOrigin } from './course-row';
import { OWN_COURSE_KIND, type OwnCourse } from './format';
import { toUnit } from './to-unit';

/** A course as it lies on this device. */
export interface ShelfCourse {
  course: OwnCourse;
  origin: CourseOrigin;
  addedAt: number;
}

/** One line of the list. */
export interface ShelfEntry extends Pick<OwnCourse, 'id' | 'version' | 'title' | 'lang' | 'explainIn' | 'level' | 'madeBy'> {
  /** How many. */
  parts: number;
  origin: CourseOrigin;
  addedAt: number;
}

export interface ShelfList {
  /** Newest first. */
  courses: ShelfEntry[];
  /** Courses that this build cannot read. They are still here, and in the export file. */
  unreadable: number;
}

/** What was here before. Only 'added' has written something: a newer version is the choice of the reader, see `replace`. */
export type Saved = 'added' | 'same-version-here' | 'older-version-here' | 'newer-version-here';

/** What the planner and the lesson screens read of a course pack. */
export type OwnParts = Pick<CoursePack, 'units' | 'tags'>;

export interface Shelf {
  list: () => Promise<ShelfList>;
  /** null when it is not here. */
  get: (courseId: string) => Promise<ShelfCourse | null>;
  save: (input: { course: OwnCourse; origin: CourseOrigin }) => Promise<Saved>;
  /**
   * Puts a newer version in the place of the one here. Without `origin` the course still comes from where it came
   * from. Throws a `StoreError` of kind 'course-missing' or 'course-not-newer'.
   */
  replace: (input: { course: OwnCourse; origin?: CourseOrigin }) => Promise<void>;
  /** The answers stay in the log, as with everything that is deleted. */
  remove: (courseId: string) => Promise<void>;
  /** Every part of every course of this language, for the planner and the lesson screens. */
  parts: (lang: Lang) => Promise<OwnParts>;
}

export interface ShelfDeps {
  store: { rows: Pick<Store['rows'], 'documents'> };
  now?: () => number;
}

export function createShelf({ store, now = Date.now }: ShelfDeps): Shelf {
  const { documents } = store.rows;

  async function get(courseId: string): Promise<ShelfCourse | null> {
    const row = await documents.get(courseRowId(courseId));
    if (row === null) return null;
    const found = readShelfCourse(row);
    if (found === null) throw new StoreError({ kind: 'course-invalid', message: 'This build cannot read the course that is here.' });
    return found;
  }

  /** Newest first. null stands for a course that cannot be read. */
  async function readAll(): Promise<(ShelfCourse | null)[]> {
    const rows = await documents.where('kind', OWN_COURSE_KIND);
    return rows.toSorted((a, b) => b.at - a.at).map((row) => readShelfCourse(row));
  }

  return {
    get,
    list: async () => {
      const all = await readAll();
      const readable = all.filter((found) => found !== null);
      return { courses: readable.map((found) => entryOf(found)), unreadable: all.length - readable.length };
    },
    save: async ({ course, origin }) => {
      const here = await get(course.id);
      if (here !== null) return versionHere({ here: here.course.version, offered: course.version });
      await documents.put(rowOf({ course, origin, addedAt: now() }));
      return 'added';
    },
    replace: async ({ course, origin }) => {
      const here = await get(course.id);
      if (here === null) throw new StoreError({ kind: 'course-missing', message: 'There is no course to replace.' });
      if (course.version <= here.course.version) {
        throw new StoreError({ kind: 'course-not-newer', message: 'The course is here in this version or in a newer one.' });
      }
      await documents.put(rowOf({ course, origin: origin ?? here.origin, addedAt: here.addedAt }));
    },
    remove: (courseId) => documents.remove(courseRowId(courseId)),
    parts: async (lang) => {
      const courses = (await readAll()).flatMap((found) => (found?.course.lang === lang ? [found.course] : []));
      const parts = courses.flatMap((course) => course.parts.map((part) => toUnit(course, part)));
      return { units: parts.map(({ unit }) => unit), tags: parts.flatMap(({ tags }) => tags) };
    },
  };
}

function versionHere({ here, offered }: { here: number; offered: number }): Saved {
  if (here === offered) return 'same-version-here';
  return here < offered ? 'older-version-here' : 'newer-version-here';
}

function rowOf({ course, origin, addedAt }: ShelfCourse): DocumentRow {
  const { id, title, lang, explainIn } = course;
  return { id: courseRowId(id), kind: OWN_COURSE_KIND, at: addedAt, title, from: lang, to: explainIn, body: course, origin };
}

function readShelfCourse(row: Stored<DocumentRow>): ShelfCourse | null {
  const read = readCourse(row.body);
  const origin = courseOriginSchema.safeParse(row.origin);
  return read.ok && origin.success ? { course: read.course, origin: origin.data, addedAt: row.at } : null;
}

function entryOf({ course, origin, addedAt }: ShelfCourse): ShelfEntry {
  const { id, version, title, lang, explainIn, level, madeBy, parts } = course;
  return { id, version, title, lang, explainIn, level, madeBy, parts: parts.length, origin, addedAt };
}
