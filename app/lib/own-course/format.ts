/**
 * An own course as it is stored, synced, exported and shared: one JSON text of at most 60 KB.
 *
 * Everything in it is DATA. It is shown as text and never as HTML, it holds no address of another site, and it is
 * never given to a model as an instruction. Each device and the server read it through `ownCourseSchema`, no
 * matter where it came from: a model, a file, a paste, or the community.
 */
import { z } from 'zod';

import { EXPLAIN_LANGS, LANGS } from '#app/lib/lang';

export const OWN_COURSE_KIND = 'own-course';
/** Under the 64 KB of one synced row, with room for the row around it. */
export const OWN_COURSE_BYTES = 60_000;
export const OWN_COURSE_PARTS = 4;
export const ITEMS_PER_PART = { min: 8, max: 16 } as const;
export const LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1'] as const;

/** Control and direction characters can make a text look like another one. An address in a course is an advert or a trap. */
const FORBIDDEN = /\p{Cf}|(?![\n\t])\p{Cc}|https?:|www\./iu;
const text = (max: number) => z.string().trim().min(1).max(max).refine((value) => !FORBIDDEN.test(value), 'hidden characters or a web address');
const id = z.string().regex(/^[a-z0-9][a-z0-9.-]{0,39}$/);

const wrong = z.strictObject({ answer: text(160), mistake: id });
const seen = { id, situation: text(240).nullable(), meaning: text(200), why: text(300).nullable() };
const answers = z.array(text(200)).min(1).max(8);
const sentence = text(200);
const hint = text(80).nullable();

export const ownItemSchema = z.discriminatedUnion('type', [
  z.strictObject({ ...seen, type: z.literal('choose'), sentence, hint, answers: z.array(text(200)).length(1), wrong: z.array(wrong).min(2).max(3) }),
  z.strictObject({ ...seen, type: z.literal('gap'), sentence, hint, answers, wrong: z.array(wrong).max(5) }),
  z.strictObject({ ...seen, type: z.literal('order'), chips: z.array(text(40)).min(3).max(8), answers, wrong: z.array(wrong).max(5) }),
  z.strictObject({ ...seen, type: z.literal('translate'), answers, wrong: z.array(wrong).max(5) }),
]);

const example = z.strictObject({ target: text(200), meaning: text(200) });
const side = z.strictObject({ target: text(160), meaning: text(160), says: text(200) });

export const ownTableSchema = z.strictObject({ head: z.array(text(60)).min(1).max(5), rows: z.array(z.array(text(80)).min(1).max(5)).min(1).max(10) }).nullable();
export const ownMixUpSchema = z.strictObject({ one: side, other: side }).nullable();
export const ownWordSchema = z.strictObject({ word: text(80), meaning: text(120) });
export const ownDialogueSchema = z
  .strictObject({ title: text(80), setting: text(240), lines: z.array(z.strictObject({ who: text(40), text: text(200), meaning: text(200) })).min(2).max(14) })
  .nullable();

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
  dialogue: ownDialogueSchema,
});

export const ownCourseSchema = z
  .strictObject({
    schema: z.literal(1),
    kind: z.literal(OWN_COURSE_KIND),
    /** Random, made once. Every answer of the learner points at it, so an edit keeps it. */
    id: z.string().regex(/^[a-z0-9]{16}$/),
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
    parts: z.array(ownPartSchema).min(1).max(OWN_COURSE_PARTS),
    /** Who wrote it. The app always shows it. The wish of the learner is NOT here: it can hold private things. */
    madeBy: z.strictObject({ advanced: text(100), fast: text(100).nullable(), promptVersion: z.int().min(0), day: z.iso.date() }),
    /** What was checked, and what was found. Never more than that. */
    checked: z.strictObject({
      /** Exercises that the second reader solved without the key. 0 when there was no second reader. */
      solvedBlind: z.int().min(0),
      changed: z.int().min(0),
      dropped: z.int().min(0),
      /** The public name of a fluent person who read all of it. */
      readBy: text(80).nullable(),
    }),
  })
  .refine((course) => course.explainIn !== course.lang, 'the explanation language is the course language');

export type OwnCourse = z.infer<typeof ownCourseSchema>;
export type OwnPart = z.infer<typeof ownPartSchema>;
export type OwnItem = z.infer<typeof ownItemSchema>;
