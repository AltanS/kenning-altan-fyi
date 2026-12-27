/**
 * What a row from outside must look like: from the server, from a backup file, from the old database.
 *
 * Unknown fields pass and are kept, so an older build does not strip what a newer one wrote.
 */
import { z } from 'zod';

import { jsonValueSchema } from '#app/lib/json';
import { EXPLAIN_LANGS, LANGS } from '#app/lib/lang';
import { courseRowRefusal } from '#app/lib/own-course/course-row';
import type { ReviewEvent } from '#app/lib/tutor/types';
import type { RowCollection, Rows } from './ports';
import type { AnyRow } from './saved-row';

const id = z.string().min(1);
const lang = z.enum(LANGS);
const time = z.number();

/** Text from an imported dictionary. Only a row that never left this device has it. */
const local = z.object({ translationSnapshot: z.string().optional(), gloss: z.string().optional() }).optional();

export const rowSchemas = {
  lists: z.looseObject({ id, name: z.string(), languagePair: z.string() }),
  listItems: z.looseObject({
    id,
    listId: z.string(),
    headwordId: z.string().nullable(),
    senseId: z.string().nullable(),
    lemma: z.string(),
    translationSnapshot: z.string(),
    note: z.string(),
    from: lang.nullable(),
    to: lang.nullable(),
    addedAt: time.optional(),
    local,
  }),
  notes: z.looseObject({
    id,
    headwordId: z.string().nullable(),
    text: z.string(),
    entryId: z.string().optional(),
    keptFrom: z.object({ collection: z.enum(['notes', 'listItems']), id: z.string(), word: z.string().nullable() }).optional(),
  }),
  favorites: z.looseObject({
    id,
    headwordId: z.string().nullable(),
    senseId: z.string().nullable(),
    lemma: z.string(),
    translationSnapshot: z.string(),
    from: lang,
    to: lang,
    addedAt: time.optional(),
    local,
  }),
  history: z.looseObject({
    id,
    day: z.string(),
    at: time,
    query: z.string(),
    from: lang,
    to: lang,
    headwordId: z.string().nullable(),
    translation: z.string().nullable(),
    kind: z.enum(['word', 'sentence']).optional(),
    answeredBy: z.enum(['browser', 'bergamot', 'direct', 'model', 'list', 'device']).optional(),
    pivot: z.string().nullable().optional(),
    local,
  }),
  documents: z.looseObject({
    id,
    kind: z.enum(['explanation', 'room', 'sentence-notes', 'own-course', 'tutor-note']),
    at: time,
    title: z.string(),
    from: lang.nullable(),
    to: lang.nullable(),
    body: jsonValueSchema.nullable(),
    entryId: z.string().optional(),
    model: z.string().optional(),
    // What it says is judged with the course, because a newer app can know places that this one does not.
    origin: z.record(z.string(), jsonValueSchema).optional(),
    before: z.array(z.string()).optional(),
  }),
  profile: z.discriminatedUnion('kind', [
    z.looseObject({
      id: lang,
      kind: z.literal('language'),
      glossLang: lang,
      size: z.enum(['short', 'normal', 'long']),
      source: z.enum(['own', 'course']),
      startUnit: z.string().nullable(),
    }),
    z.looseObject({
      id: z.literal('me'),
      kind: z.literal('person'),
      activeLang: lang.nullable(),
      explainIn: z.enum(EXPLAIN_LANGS),
      lookupsIn: z.boolean(),
    }),
  ]),
  items: z.looseObject({
    id,
    lang,
    lemma: z.string(),
    glossLang: lang,
    gloss: z.string(),
    glossSource: z.enum(['list', 'device', 'guess', 'own']),
    conceptId: z.string().nullable(),
    source: z.enum(['looked-up', 'opened', 'starred', 'list', 'room', 'tutor']),
    entryId: z.string().nullable(),
    context: z.string().nullable(),
    contextGloss: z.string().nullable(),
    contextForm: z.string().nullable(),
    addedAt: time,
    lookups: z.number(),
    lastLookupAt: time,
    local,
  }),
} satisfies { [C in RowCollection]: z.ZodType<Rows[C]> };

const event = { id, itemKey: z.string(), at: time, day: z.number(), deviceId: z.string() };

export const eventSchema = z.discriminatedUnion('kind', [
  z.looseObject({
    ...event,
    kind: z.literal('answer'),
    exercise: z.enum(['gap', 'choose', 'order', 'form', 'translate', 'recall', 'flip', 'legacy']),
    exerciseId: z.string().nullable(),
    verdict: z.enum(['correct', 'miss', 'not-checked']),
    rating: z.enum(['again', 'hard', 'good', 'easy']),
    hintUsed: z.boolean(),
    retry: z.boolean(),
    errorTag: z.string().optional(),
    ms: z.number().optional(),
  }),
  z.looseObject({ ...event, kind: z.enum(['void', 'hide', 'known']), ref: z.string() }),
]) satisfies z.ZodType<ReviewEvent>;

/** A screen would break on a row that fails here, so such a row must not get into its table. */
export function isReadableRow({ collection, row }: { collection: RowCollection; row: AnyRow }): boolean {
  return rowSchemas[collection].safeParse(row).success && courseRowRefusal(row) === null;
}
