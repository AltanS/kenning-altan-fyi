/**
 * An own course as it is stored, synced, exported and shared: one JSON text of at most 60 KB.
 *
 * Everything in it is DATA. It is shown as text and never as HTML, it holds no address of another site, and it is
 * never given to a model as an instruction. Each device and the server read it through `ownCourseSchema`, no
 * matter where it came from: a model, a file, a paste, or the community.
 */
import { z } from 'zod';

import { PROVIDER_IDS } from '#app/lib/ai/model/port';
import { EXPLAIN_LANGS, LANGS } from '#app/lib/lang';
import { countVariants } from '#app/lib/tutor/check/expand';

export const OWN_COURSE_KIND = 'own-course';
/** Under the 64 KB of one synced row, with room for the row around it. */
export const OWN_COURSE_BYTES = 60_000;
/** The `schema` that this app writes and reads. A newer app may write a higher one. */
const OWN_COURSE_FORM = 1;
export const OWN_COURSE_PARTS = 4;
export const ITEMS_PER_PART = { min: 8, max: 16 } as const;
export const LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1'] as const;
/** 'read': a reader has read every sentence that no solving reads: the card, the dialogue and each answer in its sentence. */
export const CHECKS = ['code', 'solved', 'wrong-answers', 'read'] as const;
export type OwnCheck = (typeof CHECKS)[number];

/**
 * Answers written out. A pattern such as "[a|b] [c|d]" stands for many, and the checker compares every one with
 * every other one. So they are counted here, before any check runs.
 */
export const VARIANTS = { answers: 64, wrong: 32, course: 700 } as const;

/** Control, direction and half characters can make a text look like another one. An address in a course is an advert or a trap. */
const FORBIDDEN =
  /\p{Cf}|\p{Cs}|(?![\n\t])\p{Cc}|https?:|www\.|[\p{L}\p{N}-]\.(?:com|net|org|io|me|ly|gg|ru|info|xyz|app|dev|link|de|tr|es|uk)(?![\p{L}\p{N}])|[@#][\p{L}\p{N}_]|\d{9}/iu;
const clean = (value: string): boolean => !FORBIDDEN.test(value);
/** A letter of another script can look like a Latin one, and then nobody can type the key. U+02BC is an apostrophe. */
const FOREIGN_LETTER = /(?![\p{Script=Latin}\u02BC])\p{L}/u;

const text = (max: number) => z.string().trim().min(1).max(max).refine(clean, 'hidden characters or an address');
const mayBeEmpty = (max: number) => z.string().trim().max(max).refine(clean, 'hidden characters or an address');
/** A text in the course language. */
const own = (max: number) =>
  text(max).refine((value) => value === value.normalize('NFC') && !FOREIGN_LETTER.test(value), 'not composed, or a letter that is not Latin');
const id = z.string().regex(/^[a-z0-9][a-z0-9.-]{0,39}$/);
const itemId = z.string().regex(/^[a-z0-9]{6}$/);
const courseId = z.string().regex(/^[a-z0-9]{16}$/);

const wrong = z.strictObject({ answer: own(160), mistake: id });
/** Right language with another shade, or right but not the form of the part. Never a mistake and never the answer. */
const other = z.array(z.strictObject({ answer: own(160), says: text(200) })).max(2);
/** What the other person said just before, in the course language. */
const before = z.strictObject({ who: text(40), text: own(200), meaning: text(200) }).nullable();
const seen = { id: itemId, before, situation: text(240).nullable(), meaning: text(200), why: text(300).nullable() };
const answers = z.array(own(200)).min(1).max(16);
const sentence = own(200);
const hint = own(40).nullable();

const written = (patterns: readonly string[]): number => patterns.reduce((sum, pattern) => sum + countVariants(pattern), 0);
const notAnswers = (item: { wrong: { answer: string }[]; other: { answer: string }[] }): string[] => [...item.wrong, ...item.other].map((entry) => entry.answer);

export const ownItemSchema = z
  .discriminatedUnion('type', [
    // In a "choose" the other form must be wrong in the situation, so there is no third kind of option.
    z.strictObject({ ...seen, type: z.literal('choose'), sentence, hint, answers: z.array(own(200)).length(1), wrong: z.array(wrong).min(2).max(3), other: other.max(0) }),
    z.strictObject({ ...seen, type: z.literal('gap'), sentence, hint, answers, wrong: z.array(wrong).max(5), other }),
    z.strictObject({ ...seen, type: z.literal('order'), chips: z.array(own(40)).min(3).max(8), answers, wrong: z.array(wrong).max(5), other }),
    z.strictObject({ ...seen, type: z.literal('translate'), answers, wrong: z.array(wrong).max(5), other }),
  ])
  .refine((item) => written(item.answers) <= VARIANTS.answers, { path: ['answers'], message: `more than ${VARIANTS.answers} answers written out` })
  .refine((item) => written(notAnswers(item)) <= VARIANTS.wrong, { path: ['wrong'], message: `more than ${VARIANTS.wrong} wrong and other answers written out` });

/** A text of the card or the dialogue in the course language, as a ruling may put it right. */
export const ownTextSchema = own(160);

const example = z.strictObject({ target: own(200), meaning: text(200) });
const side = z.strictObject({ target: own(160), meaning: text(160), says: text(200) });

export const ownTableSchema = z
  .strictObject({ head: z.array(mayBeEmpty(60)).min(1).max(5), rows: z.array(z.array(mayBeEmpty(80)).min(1).max(5)).min(1).max(10) })
  .nullable();
export const ownMixUpSchema = z.strictObject({ one: side, other: side }).nullable();
export const ownWordSchema = z.strictObject({ word: own(80), meaning: text(120) });
export const ownDialogueSchema = z
  .strictObject({ title: text(80), setting: text(240), lines: z.array(z.strictObject({ who: text(40), text: own(200), meaning: text(200) })).min(2).max(14) })
  .nullable();

/**
 * One model that worked on a course, or several. `via` is where it ran. null: more than one place, or a pasted answer,
 * where the name is only a claim. No address stands here: a server that the learner typed is 'custom'.
 */
export const writerSchema = z.strictObject({ via: z.enum(PROVIDER_IDS).nullable(), model: text(100) });

export const ownPartSchema = z.strictObject({
  id,
  title: text(80),
  goal: text(200),
  rule: z.strictObject({
    short: text(160),
    body: text(2400),
    table: ownTableSchema,
    examples: z.array(example).min(2).max(6),
    mixUp: ownMixUpSchema,
  }),
  mistakes: z.array(z.strictObject({ id, say: text(400) })).min(1).max(8),
  words: z.array(ownWordSchema).max(16),
  items: z.array(ownItemSchema).min(ITEMS_PER_PART.min).max(ITEMS_PER_PART.max),
});

const isUnique = (ids: readonly string[]): boolean => new Set(ids).size === ids.length;
const variantsOf = (parts: readonly z.infer<typeof ownPartSchema>[]): number =>
  parts.flatMap((part) => part.items).reduce((sum, item) => sum + written([...item.answers, ...notAnswers(item)]), 0);

export const ownCourseSchema = z
  .strictObject({
    schema: z.literal(OWN_COURSE_FORM),
    kind: z.literal(OWN_COURSE_KIND),
    /** Random, made once. Every answer of the learner points at it, so an edit keeps it. */
    id: courseId,
    /** Counts up with every change of the content. */
    version: z.int().min(1),
    lang: z.enum(LANGS),
    explainIn: z.enum(EXPLAIN_LANGS),
    level: z.enum(LEVELS),
    title: text(80),
    goal: text(200),
    /** What grammars call it: "-miş'li geçmiş zaman, reported past". */
    name: text(120),
    assumes: z.array(text(160)).max(5),
    /** The words a learner would type to find it. */
    tags: z.array(text(30)).max(6),
    /** What belongs to the topic and is not in the course, one sentence for the learner. May be empty. */
    notHere: mayBeEmpty(200),
    /** Has rough words. */
    rough: z.boolean(),
    /** The course that this one is a copy of. */
    from: z.strictObject({ id: courseId, version: z.int().min(1) }).nullable(),
    parts: z.array(ownPartSchema).min(1).max(OWN_COURSE_PARTS),
    /** A short talk that uses the whole course. */
    dialogue: ownDialogueSchema,
    /**
     * Who wrote it. The app always shows it. The wish of the learner is NOT here: it can hold private things.
     * `how`: a run of this app, an answer pasted from a chat, or a file. Only "run" on this device is more than a claim.
     */
    madeBy: z.strictObject({
      advanced: writerSchema,
      /** null: no second reader saw it. */
      fast: writerSchema.nullable(),
      how: z.enum(['run', 'paste', 'file']),
      promptVersion: z.int().min(0),
      day: z.iso.date(),
    }),
    /** What was checked, and what was found. Never more than that. */
    checked: z.strictObject({
      /** Exercises that the second reader solved without the key. 0 when there was no second reader. */
      solvedBlind: z.int().min(0),
      changed: z.int().min(0),
      dropped: z.int().min(0),
      /** Which checks ran. */
      checks: z.array(z.enum(CHECKS)).max(CHECKS.length),
      /** Exercises that the writer kept although the second reader answered otherwise. */
      keptAgainst: z.int().min(0),
      /** Ids of the parts that hold exercises whose check did not finish. */
      unfinished: z.array(id).max(OWN_COURSE_PARTS).default([]),
    }),
  })
  .refine((course) => course.explainIn !== course.lang, 'the explanation language is the course language')
  .refine((course) => isUnique(course.parts.map((part) => part.id)), 'two parts have one id')
  .refine((course) => isUnique(course.parts.flatMap((part) => part.items.map((item) => item.id))), 'two exercises have one id')
  .refine((course) => isUnique(course.parts.flatMap((part) => part.mistakes.map((mistake) => mistake.id))), 'two mistakes have one id')
  .refine((course) => variantsOf(course.parts) <= VARIANTS.course, `more than ${VARIANTS.course} answers written out`);

/** What every form of a course has, whatever a newer app adds or takes away. */
export const newerCourseSchema = z.object({
  schema: z.int().gt(OWN_COURSE_FORM),
  kind: z.literal(OWN_COURSE_KIND),
  id: courseId,
  version: z.int().min(1),
});

export type OwnCourse = z.infer<typeof ownCourseSchema>;
export type Writer = z.infer<typeof writerSchema>;
export type OwnPart = z.infer<typeof ownPartSchema>;
export type OwnItem = z.infer<typeof ownItemSchema>;
