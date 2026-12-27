/**
 * The shape of every content file, as zod. The exercise, unit, tag and scene types are those of the
 * contract in app/lib/tutor/types.ts, and the lines at the bottom fail the typecheck when they drift.
 * Strict objects, so a misspelled field is an error and not silently dropped.
 */
import { z } from 'zod';

import { LANGS, type Lang } from '#app/lib/lang';
import type { Concept, Phrase, SentenceRow, TopicId } from '#app/lib/dictionary/contracts';
import type { ErrorTag, ExerciseItem, Scene, Unit } from '#app/lib/tutor/types';

const langSchema = z.enum(LANGS);
const levelSchema = z.enum(['A1', 'A2']);
const text = z.string().min(1);

/** The twelve topics of SPEC 6, by their ids in the dictionary contract. */
export const TOPICS = [
  'first-words', 'people', 'home', 'food', 'shopping', 'town', 'time', 'work', 'body', 'free-time', 'nature', 'qualities',
] as const satisfies readonly TopicId[];

export const bothSchema = z.strictObject({ en: text, de: text });
export const glossSchema = z.partialRecord(langSchema, text);

const wrongSchema = z.strictObject({ answer: text, tag: text });
const itemBase = {
  id: text,
  gloss: glossSchema,
  strict: z.literal(true).optional(),
  why: bothSchema.optional(),
  situation: bothSchema.optional(),
  other: z.array(z.strictObject({ answer: text, says: bothSchema })).optional(),
  before: z.strictObject({ who: text, text, meaning: bothSchema }).optional(),
  whole: z.literal(true).optional(),
};
const answers = { accepted: z.array(text).min(1), wrong: z.array(wrongSchema) };

export const itemSchema = z.discriminatedUnion('type', [
  z.strictObject({ ...itemBase, ...answers, type: z.literal('gap'), sentence: text, cue: text.optional(), open: z.literal(true).optional() }),
  z.strictObject({ ...itemBase, type: z.literal('choose'), sentence: text, cue: text.optional(), accepted: z.tuple([text]), wrong: z.array(wrongSchema) }),
  z.strictObject({ ...itemBase, ...answers, type: z.literal('order'), tokens: z.array(text).min(2) }),
  z.strictObject({ ...itemBase, ...answers, type: z.literal('form'), lemma: text, slot: text }),
  z.strictObject({ ...itemBase, ...answers, type: z.literal('translate') }),
]);

export const tagSchema = z.strictObject({ id: text, unit: text, ask: bothSchema.optional(), say: bothSchema });

/** content/course/<lang>/tags.json is one list. The design samples keep all languages in one record. */
export const tagFileSchema = z.union([z.array(tagSchema), z.partialRecord(langSchema, z.array(tagSchema))]);

const exampleSchema = z.strictObject({ target: text, gloss: glossSchema });
const ruleSchema = z.strictObject({
  short: bothSchema,
  body: bothSchema,
  table: z.strictObject({ head: z.array(bothSchema), rows: z.array(z.array(z.string())).max(7) }).optional(),
  examples: z.array(exampleSchema),
  contrast: z.partialRecord(langSchema, bothSchema),
  mix: z.tuple([
    z.strictObject({ target: text, gloss: glossSchema, says: bothSchema }),
    z.strictObject({ target: text, gloss: glossSchema, says: bothSchema }),
  ]).optional(),
});

export const unitSchema = z.strictObject({
  schema: z.literal(1),
  id: text,
  lang: langSchema,
  order: z.number().int().min(1),
  level: z.enum(['A1', 'A2', 'B1', 'B2', 'C1']),
  title: bothSchema,
  goal: bothSchema,
  requires: z.array(text),
  rule: ruleSchema,
  tags: z.array(text),
  vocab: z.array(text).max(12),
  items: z.array(itemSchema),
  triggers: z.strictObject({ slots: z.array(text), words: z.array(text) }).optional(),
  checks: z.array(z.enum(['schema', 'keys', 'forms', 'vocabulary', 'languagetool', 'zemberek', 'blind2', 'solved-once', 'human'])),
  readBy: text.optional(),
}).refine((unit) => !unit.checks.includes('human') || unit.readBy !== undefined, "'human' in checks needs readBy");

const talkAnswerSchema = z
  .strictObject({
    id: text,
    phrases: z.array(text).min(1),
    note: text,
    say: text.optional(),
    price: text.optional(),
    per: z.array(z.enum(['night', 'person'])).min(1).optional(),
  })
  .refine((answer) => answer.per === undefined || answer.price !== undefined, "'per' says what the price counts for, so it needs a price");
const talkMatterSchema = z.strictObject({
  id: text,
  answers: z.array(talkAnswerSchema),
  asks: z.array(text),
  many: z.literal(true).optional(),
  after: z.array(text).optional(),
});

export const sceneSchema = z.strictObject({
  schema: z.literal(1),
  id: text,
  lang: langSchema,
  level: levelSchema,
  after: text,
  title: bothSchema,
  setting: bothSchema,
  partner: z.strictObject({ name: text, who: bothSchema, address: z.enum(['du', 'Sie', 'tú', 'usted', 'sen', 'siz', 'you']) }),
  goals: z.array(z.strictObject({ id: text, say: bothSchema, phrases: z.array(text).min(1), model: text, gloss: glossSchema })).min(3).max(5),
  turns: z.array(z.strictObject({ id: text, partner: text, gloss: glossSchema, goal: text.optional(), task: itemSchema })).min(5).max(8),
  talk: z
    .strictObject({
      role: text,
      facts: z.array(text).min(1),
      knows: z.array(text).min(1).optional(),
      lines: z.array(text).min(3).max(5),
      total: text.optional(),
      unknown: text,
      matters: z.array(talkMatterSchema).min(1).optional(),
      totalOf: z.array(text).min(1).optional(),
      opening: text,
      close: text,
      maxTurns: z.number().int().min(1),
    })
    .optional(),
});

const formsSchema = z.record(z.string(), text);
const wordSchema = z.strictObject({
  lemma: text,
  article: text.optional(),
  gender: z.enum(['m', 'f', 'n']).optional(),
  also: z.array(text).optional(),
  near: z.array(text).optional(),
  variants: z.array(text).optional(),
  aux: z.enum(['haben', 'sein']).optional(),
  sep: text.optional(),
  uncountable: z.literal(true).optional(),
  forms: formsSchema,
});
const perLang = <Schema extends z.ZodType>(schema: Schema) => z.strictObject({ en: schema, de: schema, es: schema, tr: schema });

export const conceptSchema = z.strictObject({
  id: text,
  topic: z.enum(TOPICS),
  band: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  pos: z.enum(['noun', 'verb', 'adj', 'adv', 'phrase', 'function']),
  hint: perLang(text).optional(),
  notes: z.partialRecord(langSchema, perLang(text)).optional(),
  words: perLang(wordSchema),
  example: perLang(text),
  exampleForm: perLang(text),
});

const phraseTextSchema = z.strictObject({ text, register: z.enum(['informal', 'formal']).optional() });
export const phraseSchema = z.strictObject({
  id: text,
  topic: z.enum(TOPICS),
  texts: perLang(z.array(phraseTextSchema).min(1).max(2)),
  also: z.partialRecord(langSchema, z.array(text)).optional(),
});

const sentenceOrigin = { lang: langSchema, id: text, text, author: text, licence: text };
export const sentenceSchema = z.strictObject({
  ...sentenceOrigin,
  concepts: z.array(text),
  pairs: z.array(z.strictObject(sentenceOrigin)),
});

/** Function words and names that are known without a concept, see SPEC 5. */
export const functionWordsSchema = z.partialRecord(langSchema, z.array(text));
export const namesSchema = z.array(text);
export const teacherNotesSchema = z.record(z.string(), z.strictObject({ en: text.optional(), de: text.optional() }));

export type FunctionWords = Partial<Record<Lang, string[]>>;

type Mutual<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
/** With every field required, a field that only one side has shows up, also an optional one. */
type Full<T> = T extends object ? { [Key in keyof T]-?: Full<T[Key]> } : T;
type Same<A, B> = Mutual<A, B> extends true ? Mutual<Full<A>, Full<B>> : false;
export const matchesContract: [
  Same<z.infer<typeof itemSchema>, ExerciseItem>,
  Same<z.infer<typeof unitSchema>, Unit>,
  Same<z.infer<typeof tagSchema>, ErrorTag>,
  Same<z.infer<typeof sceneSchema>, Scene>,
  Same<z.infer<typeof conceptSchema>, Concept>,
  Same<z.infer<typeof sentenceSchema>, SentenceRow>,
  Same<z.infer<typeof phraseSchema>, Phrase>,
] = [true, true, true, true, true, true, true];
