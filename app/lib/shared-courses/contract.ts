/**
 * What the community endpoints under `/api/v2/courses` take and answer. The screens and the server both read it
 * from here, so an answer that does not fit is found by the reader of it and not three screens later.
 *
 * The course itself is `ownCourseSchema` of `app/lib/own-course/format.ts`. Nothing of it is repeated here.
 */
import { z } from 'zod';

import { EXPLAIN_LANGS, LANGS, type Both } from '#app/lib/lang';
import { LEVELS, ownCourseSchema } from '#app/lib/own-course/format';
import { listedWriterSchema } from './writer';

export const COURSES_PATH = '/api/v2/courses';

export interface CourseLicence {
  /** Stored with every course that is shared under it. Another text needs another id. */
  id: string;
  /** What the author agrees to, word for word. */
  text: Both;
  /** The licence's own page at creativecommons.org, shown beside the text. */
  deed: Both;
}

/** The licence of the community. CC0, so a course can be passed on and changed by anybody without a name to carry. */
export const COURSE_LICENCE: CourseLicence = {
  id: 'cc0-1.0',
  text: {
    en: 'I made this course with the app or wrote it. I give it to everybody, for any use, under CC0 1.0 Universal. I cannot take this back for copies that others already have, and nobody has to name me.',
    de: 'Ich habe diesen Kurs mit der App erstellt oder geschrieben. Ich stelle ihn jedem für jede beliebige Nutzung unter CC0 1.0 Universal zur Verfügung. Für Kopien, die andere bereits haben, kann ich dies nicht widerrufen, und niemand muss mich nennen.',
  },
  deed: {
    en: 'https://creativecommons.org/publicdomain/zero/1.0/deed.en',
    de: 'https://creativecommons.org/publicdomain/zero/1.0/deed.de',
  },
};

/**
 * Where one version of a shared course stands. Only `public` is ever shown to anybody but its author.
 *
 * `replaced` is a version that was public until the next one was. It never leaves the server: it is kept because
 * people who have the old copy may still report something in it.
 */
export const COURSE_STATES = ['waiting', 'public', 'refused', 'withdrawn', 'taken-down', 'replaced'] as const;
export type CourseState = (typeof COURSE_STATES)[number];
export const AUTHOR_STATES = ['waiting', 'public', 'refused', 'withdrawn', 'taken-down'] as const satisfies readonly CourseState[];

/** The language in it is wrong, it insults or threatens people, it is copied from somebody, something else. */
export const REPORT_REASONS = ['language', 'insult', 'copied', 'other'] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];

export const COURSE_LIMITS = {
  /** Waiting courses of one account at one time. */
  waiting: 5,
  /** One check of a course costs up to some seconds of the server's time, so it has a limit of its own. */
  sharesPerHour: 20,
  /** For one network address, or one /64 network. */
  reportsPerHour: 5,
  /** A course with so many open reports is already the first thing the owner looks at. One more is not stored. */
  openReports: 50,
  reportText: 500,
  /** What the owner may write to the author, beside the reason from the list. */
  reasonText: 500,
  /** Courses on one page of the public list. */
  page: 24,
  version: 9999,
} as const;

/** The id of a course in `ownCourseSchema`. tests/unit/shared-courses/contract.test.ts holds the two together. */
export const courseIdSchema = z.string().regex(/^[a-z0-9]{16}$/);
const version = z.int().min(1).max(COURSE_LIMITS.version);
const lang = z.enum(LANGS);
const explainIn = z.enum(EXPLAIN_LANGS);
const level = z.enum(LEVELS);
/** `2026-12-26`, in UTC. */
const day = z.iso.date();
/** The public name of the author, or `null`. */
const sharedBy = z.string().nullable();
/** The name of a person who speaks the language well and has read this version, or `null`: no person has. */
const readBy = z.string().nullable();
/** Has rough words: the author says so, or the owner of the server marked it. */
const rough = z.boolean();

/** The search of `GET /api/v2/courses`. A filter that is left out does not filter. */
export const courseQuerySchema = z.object({
  lang: lang.optional(),
  level: level.optional(),
  explainIn: explainIn.optional(),
  page: z.coerce.number<string>().int().min(1).max(1000).default(1),
});
export type CourseQuery = z.output<typeof courseQuerySchema>;

/** One line of the public list. */
export const courseCardSchema = z.object({
  id: courseIdSchema,
  version,
  title: z.string(),
  goal: z.string(),
  lang,
  level,
  explainIn,
  parts: z.int(),
  exercises: z.int(),
  sharedBy,
  readBy,
  rough,
  /** The model that wrote it, as the file says. */
  writer: listedWriterSchema,
  /** Says whether the reader has this very content, see `contentHash` of app/lib/own-course/copy.ts. */
  contentHash: z.string(),
  /** When this version became public. */
  day,
});
export type CourseCard = z.infer<typeof courseCardSchema>;

/** `GET /api/v2/courses` */
export const courseListSchema = z.object({
  courses: z.array(courseCardSchema),
  page: z.int(),
  /** At least 1, also when nothing was found. */
  pages: z.int(),
  total: z.int(),
});
export type CourseList = z.infer<typeof courseListSchema>;

/**
 * `GET /api/v2/courses/:id`
 *
 * `rough` beside the course is what counts. The one inside, `course.rough`, is what the author said, and nobody
 * changes the file of an author.
 */
export const publicCourseSchema = z.object({
  course: ownCourseSchema,
  sharedBy,
  readBy,
  rough,
  day,
  /** The id of the licence that the author agreed to. */
  licence: z.string(),
});
export type PublicCourse = z.infer<typeof publicCourseSchema>;

/** One version of one of the reader's own shared courses. */
export const ownSharedCourseSchema = z.object({
  id: courseIdSchema,
  version,
  title: z.string(),
  lang,
  level,
  explainIn,
  sharedBy,
  state: z.enum(AUTHOR_STATES),
  /** What the owner of the server wrote, for `refused` and `taken-down`. */
  reason: z.string().nullable(),
  /** Since when it is in this state. */
  day,
});
export type OwnSharedCourse = z.infer<typeof ownSharedCourseSchema>;

/** `GET /api/v2/courses/mine`, newest first. A course with a public and a waiting version stands in it twice. */
export const ownSharedCoursesSchema = z.object({ courses: z.array(ownSharedCourseSchema) });
export type OwnSharedCourses = z.infer<typeof ownSharedCoursesSchema>;

/** The body of `POST /api/v2/courses/share`. The server judges the course itself, see `judge.server.ts`. */
export interface ShareRequest {
  course: z.input<typeof ownCourseSchema>;
  publicName: string | null;
  /** The `id` of the `COURSE_LICENCE` that the author has read and ticked. */
  licence: string;
}

/** The answer to a course that was taken. `public` only when the very same version is public already. */
export const shareAnswerSchema = z.object({ id: courseIdSchema, version, state: z.enum(['waiting', 'public']) });
export type ShareAnswer = z.infer<typeof shareAnswerSchema>;

export const courseFaultSchema = z.object({
  /** An exercise id, a part id, or the path of a field. An exercise is named once, however much is wrong in it. */
  at: z.string(),
  says: z.string(),
});
export type CourseFault = z.infer<typeof courseFaultSchema>;

/** Why a course was not taken, as `error`, beside the refusals that every endpoint with a session has. */
export const SHARE_REFUSALS = [
  /** 409. The author agreed to another licence than the one of today, because the app is older than the server. */
  'other-licence',
  /** 400, with `faults`. */
  'invalid-course',
  /** 400. Letters, digits, spaces and _ . - only, 2 to 32 of them, and no name like "admin". */
  'invalid-name',
  /** 413. */
  'course-too-large',
  /** 409. Another account shares courses under this name. */
  'name-taken',
  /** 409. Another account has shared a course with this id. */
  'id-taken',
  /** 409. The same content is here already, or was refused or taken down. */
  'same-content',
  /** 409. This version was shared before. Count the version up. */
  'old-version',
  /** 409. */
  'too-many-waiting',
  /** 429, with `Retry-After`. */
  'too-fast',
] as const;
export type ShareRefusal = (typeof SHARE_REFUSALS)[number];

export const shareRefusalSchema = z.object({ error: z.enum(SHARE_REFUSALS), faults: z.array(courseFaultSchema).optional() });

/** `POST /api/v2/courses/:id/take-back`. It takes back every version. */
export const takeBackAnswerSchema = z.object({ id: courseIdSchema, state: z.literal('withdrawn') });
export type TakeBackAnswer = z.infer<typeof takeBackAnswerSchema>;

/** Characters that nobody sees, except the line break. An emoji made of several is still an emoji without them. */
const UNSEEN = /\p{Cf}|\p{Cs}|(?!\n)\p{Cc}/gu;

/** The body of `POST /api/v2/courses/:id/report`. */
export const reportRequestSchema = z.strictObject({
  version,
  /** The id of an exercise, or `null` for the whole course. The server looks it up in the course. */
  exercise: z.string().max(40).nullable(),
  reason: z.enum(REPORT_REASONS),
  text: z
    .string()
    .max(COURSE_LIMITS.reportText)
    .nullable()
    .transform((typed) => typed?.replace(UNSEEN, '').trim() || null),
  /** Needs a session. Only then is the account of the reporter stored. */
  wantsAnswer: z.boolean(),
});
export type ReportRequest = z.input<typeof reportRequestSchema>;

export const reportAnswerSchema = z.object({ received: z.literal(true) });
