/**
 * The own courses on this device, for the screens. Nobody else writes such a row.
 *
 * One course is one row of `documents`, so it syncs, is in the export file and is erased like everything else.
 * The store judges it again when it is written (app/lib/store/course-versions.ts). A course that is no course,
 * or that is too large, throws a `StoreError` of kind 'course-invalid' or 'course-too-large'. Where a course of a
 * newer app stands, everything but `list` and `remove` throws one of kind 'course-newer-app'.
 *
 * THE ANSWERS OF THE LEARNER ARE NOT IN HERE. They are in the review log, under the id of the course and of the
 * part. So a new version keeps the calendar of every part that it still has, and a course that was removed and
 * comes back has its calendar again.
 */
import type { Lang } from '#app/lib/lang';
import type { DocumentRow, Store, Stored } from '#app/lib/store/ports';
import { StoreError } from '#app/lib/store/store-error';
import type { CoursePack } from '#app/lib/tutor/types';
import { contentName, copyOf, isSameCourse } from './copy';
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

/** A course that only a newer version of the app can read. */
export interface NewerCourse {
  id: string;
  title: string;
  explainIn: Lang | null;
}

export interface ShelfList {
  /** Newest first. */
  courses: ShelfEntry[];
  /** They are still here, sync, and are in the export file. */
  newerApp: NewerCourse[];
}

/**
 * What was here before. Only 'added' and 'added-as-copy' have written something: a newer version is the choice of
 * the reader, see `replace`.
 */
export type Saved = 'added' | 'added-as-copy' | 'same-version-here' | 'older-version-here' | 'newer-version-here';

export interface SavedCourse {
  saved: Saved;
  /** The course that the reader has now. Of a copy it is a new id. */
  id: string;
}

/** What the planner and the lesson screens read of a course pack. */
export type OwnParts = Pick<CoursePack, 'units' | 'tags'>;

export interface Shelf {
  list: () => Promise<ShelfList>;
  /** null when it is not here. */
  get: (courseId: string) => Promise<ShelfCourse | null>;
  /** The same version with other content keeps nobody out: the course comes beside the one here, as a copy. */
  save: (input: { course: OwnCourse; origin: CourseOrigin }) => Promise<SavedCourse>;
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

/** Many more than a learner changes a course while another device is away. Of an older version a copy is made. */
const NAMES_KEPT = 40;

export function createShelf({ store, now = Date.now }: ShelfDeps): Shelf {
  const { documents } = store.rows;

  async function get(courseId: string): Promise<ShelfCourse | null> {
    const row = await documents.get(courseRowId(courseId));
    return row === null ? null : shelfCourseOf(row);
  }

  /** Newest first. */
  async function readAll(): Promise<{ row: Stored<DocumentRow>; found: ShelfCourse | null }[]> {
    const rows = await documents.where('kind', OWN_COURSE_KIND);
    return rows.toSorted((a, b) => b.at - a.at).map((row) => ({ row, found: readShelfCourse(row) }));
  }

  const put = async ({ course, origin }: Pick<ShelfCourse, 'course' | 'origin'>): Promise<void> => {
    await documents.put(rowOf({ course, origin, addedAt: now() }));
  };

  return {
    get,
    list: async () => {
      const all = await readAll();
      return {
        courses: all.flatMap(({ found }) => (found === null ? [] : [entryOf(found)])),
        newerApp: all.flatMap(({ row, found }) => (found === null ? [newerCourseOf(row)] : [])),
      };
    },
    save: async ({ course, origin }) => {
      const here = await get(course.id);
      if (here === null) {
        await put({ course, origin });
        return { saved: 'added', id: course.id };
      }
      const saved = versionHere({ here: here.course.version, offered: course.version });
      if (saved !== 'same-version-here' || isSameCourse(here.course, course)) return { saved, id: course.id };
      const copy = copyOf(course);
      if ((await get(copy.id)) !== null) return { saved, id: copy.id };
      await put({ course: copy, origin });
      return { saved: 'added-as-copy', id: copy.id };
    },
    replace: async ({ course, origin }) => {
      const row = await documents.get(courseRowId(course.id));
      if (row === null) throw new StoreError({ kind: 'course-missing', message: 'There is no course to replace.' });
      const here = shelfCourseOf(row);
      if (course.version <= here.course.version) {
        throw new StoreError({ kind: 'course-not-newer', message: 'The course is here in this version or in a newer one.' });
      }
      // So that no device takes the versions before this one for a course of its own (store/kept-course.ts).
      const before = [...new Set([contentName(here.course), ...(row.before ?? [])])].slice(0, NAMES_KEPT);
      await documents.put({ ...rowOf({ course, origin: origin ?? here.origin, addedAt: here.addedAt }), before });
    },
    remove: (courseId) => documents.remove(courseRowId(courseId)),
    parts: async (lang) => {
      const courses = (await readAll()).flatMap(({ found }) => (found?.course.lang === lang ? [found.course] : []));
      const parts = courses.flatMap((course) => course.parts.map((part) => toUnit(course, part)));
      return { units: parts.map(({ unit }) => unit), tags: parts.flatMap(({ tags }) => tags) };
    },
  };
}

function versionHere({ here, offered }: { here: number; offered: number }): Exclude<Saved, 'added' | 'added-as-copy'> {
  if (here === offered) return 'same-version-here';
  return here < offered ? 'older-version-here' : 'newer-version-here';
}

function rowOf({ course, origin, addedAt }: ShelfCourse): DocumentRow {
  const { id, title, lang, explainIn } = course;
  return { id: courseRowId(id), kind: OWN_COURSE_KIND, at: addedAt, title, from: lang, to: explainIn, body: course, origin };
}

/** null: only a newer app can read it. The store holds no course that is broken (course-row.ts). */
function readShelfCourse(row: Stored<DocumentRow>): ShelfCourse | null {
  const read = readCourse(row.body);
  const origin = courseOriginSchema.safeParse(row.origin);
  return read.ok && origin.success ? { course: read.course, origin: origin.data, addedAt: row.at } : null;
}

function shelfCourseOf(row: Stored<DocumentRow>): ShelfCourse {
  const found = readShelfCourse(row);
  if (found === null) throw new StoreError({ kind: 'course-newer-app', message: 'A newer version of the app wrote the course that is here.' });
  return found;
}

function newerCourseOf({ id, title, to }: Stored<DocumentRow>): NewerCourse {
  return { id: id.slice(courseRowId('').length), title, explainIn: to };
}

function entryOf({ course, origin, addedAt }: ShelfCourse): ShelfEntry {
  const { id, version, title, lang, explainIn, level, madeBy, parts } = course;
  return { id, version, title, lang, explainIn, level, madeBy, parts: parts.length, origin, addedAt };
}
