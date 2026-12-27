/**
 * What a push must look like before the database sees it.
 *
 * EACH ROW IS CHECKED ALONE, AND THAT IS NOT OPTIONAL. Postgres refuses a NUL
 * character and half of a surrogate pair inside `jsonb`, and it runs out of
 * stack on deep nesting. Without this file one pasted character would make every
 * push of that account fail, for ever. A row that fails goes back by name with a
 * reason, and the other rows of the batch are stored.
 *
 * UNKNOWN FIELDS STAY. The schemas below only judge a payload. What is stored is
 * the payload as it came, so a server that is one release behind does not strip
 * the fields of a newer client. The reverse needs care in the contract: a field
 * that is added after the first release must be optional there, or this check
 * refuses the rows of every device that has not updated yet.
 */
import { z } from 'zod';

import type { JsonObject, JsonValue } from '#app/lib/json';
import { EXPLAIN_LANGS, LANGS } from '#app/lib/lang';
import { courseRowRefusal } from '#app/lib/own-course/course-row';
import {
  ROW_BYTES,
  SYNC_COLLECTIONS,
  SYNC_LIMITS,
  type PushAnswer,
  type PushRequest,
  type RejectReason,
  type SyncCollection,
  type WirePayload,
  type WireRow,
} from '#app/lib/sync/wire';

/** A saved explanation or room nests about six levels. Postgres gives up at some thousands. */
const MAX_NESTING = 32;

/**
 * A NUL character or half of a surrogate pair, as `JSON.stringify` writes them.
 * The first part of the pattern makes sure that the backslash is not itself
 * escaped, so a person may still write about "\\u0000".
 */
const UNSTORABLE_TEXT = /(?<!\\)(?:\\\\)*\\u(?:0000|d[89a-f][0-9a-f]{2})/;

const lang = z.enum(LANGS);
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

/** Any JSON. It came out of `JSON.parse`, so only its absence can be wrong. */
const anyJson = z.custom<JsonValue>((value) => value !== undefined);

/** A JSON object: not null, not a list, not a bare value. */
const jsonObject = z.custom<JsonObject>((value) => value instanceof Object && !Array.isArray(value));

const event = { itemKey: z.string(), at: z.number(), day: z.number(), deviceId: z.string() };

const languageProfile = z.object({
  kind: z.literal('language'),
  glossLang: lang,
  size: z.enum(['short', 'normal', 'long']),
  source: z.enum(['own', 'course']),
  startUnit: z.string().nullable(),
});

const personProfile = z.object({
  kind: z.literal('person'),
  activeLang: lang.nullable(),
  explainIn: z.enum(EXPLAIN_LANGS),
  lookupsIn: z.boolean(),
});

const answerEvent = z.object({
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
});

const markEvent = z.object({ ...event, kind: z.enum(['void', 'hide', 'known']), ref: z.string() });

const payloadSchemas = {
  lists: z.object({ name: z.string(), languagePair: z.string() }),
  listItems: z.object({
    listId: z.string(),
    headwordId: z.string().nullable(),
    senseId: z.string().nullable(),
    lemma: z.string(),
    translationSnapshot: z.string(),
    note: z.string(),
    from: lang.nullable(),
    to: lang.nullable(),
    addedAt: z.number().optional(),
  }),
  notes: z.object({ headwordId: z.string().nullable(), text: z.string(), entryId: z.string().optional() }),
  favorites: z.object({
    headwordId: z.string().nullable(),
    senseId: z.string().nullable(),
    lemma: z.string(),
    translationSnapshot: z.string(),
    from: lang,
    to: lang,
    addedAt: z.number().optional(),
  }),
  history: z.object({
    day,
    at: z.number(),
    query: z.string(),
    from: lang,
    to: lang,
    headwordId: z.string().nullable(),
    translation: z.string().nullable(),
    kind: z.enum(['word', 'sentence']).optional(),
    answeredBy: z.enum(['browser', 'bergamot', 'direct', 'model', 'list', 'device']).optional(),
    pivot: z.string().nullable().optional(),
  }),
  documents: z.object({
    kind: z.enum(['explanation', 'room', 'sentence-notes', 'own-course', 'tutor-note']),
    at: z.number(),
    title: z.string(),
    from: lang.nullable(),
    to: lang.nullable(),
    body: anyJson.nullable(),
    entryId: z.string().optional(),
    model: z.string().optional(),
    // What it says is judged with the course (courseRowRefusal), because a newer app can know other places.
    origin: jsonObject.optional(),
    before: z.array(z.string()).optional(),
  }),
  profile: z.discriminatedUnion('kind', [languageProfile, personProfile]),
  items: z.object({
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
    addedAt: z.number(),
    lookups: z.number(),
    lastLookupAt: z.number(),
  }),
  reviews: z.discriminatedUnion('kind', [answerEvent, markEvent]),
} satisfies { [C in SyncCollection]: z.ZodType<WirePayload<C>> };

type Accepts<C extends SyncCollection> = WirePayload<C> extends z.input<(typeof payloadSchemas)[C]> ? true : never;

/**
 * The other half of `satisfies` above: every payload the contract allows is one
 * the server takes. Without it a new value in the contract would compile here and
 * come back to the reader as "Only on this device".
 */
export const SERVER_TAKES_EVERY_PAYLOAD = {
  lists: true,
  listItems: true,
  notes: true,
  favorites: true,
  history: true,
  documents: true,
  profile: true,
  items: true,
  reviews: true,
} satisfies { [C in SyncCollection]: Accepts<C> };

const envelopeSchema = z.object({
  deviceId: z.string().min(1).max(SYNC_LIMITS.deviceIdChars),
  epoch: z.uuid().nullable(),
  // Only what a rejection needs to name the row. The rest is judged row by row.
  rows: z.array(z.looseObject({ c: z.enum(SYNC_COLLECTIONS), id: z.string() })),
});

export type PushEnvelope = z.infer<typeof envelopeSchema>;
type SentRow = PushEnvelope['rows'][number];

const deviceId = z.string().min(1).max(SYNC_LIMITS.deviceIdChars);
const lamport = z.int().min(0).max(SYNC_LIMITS.lamportMax);

/** It is stored beside the payload, whose limit does not cover it, so it has limits of its own. */
const seenVersions = z.record(deviceId, z.array(lamport)).refine((seen) => {
  const devices = Object.values(seen);
  return devices.length <= SYNC_LIMITS.seenDevices && devices.flat().length <= SYNC_LIMITS.seenVersions;
});

const head = {
  c: z.enum(SYNC_COLLECTIONS),
  id: z.string().min(1).max(SYNC_LIMITS.idChars),
  l: lamport,
  d: deviceId,
  u: z.int().min(0),
  s: seenVersions.optional(),
};

const wireRowSchema = z.discriminatedUnion('del', [
  z.object({ ...head, del: z.literal(true), p: z.null() }),
  z.object({ ...head, del: z.literal(false), p: jsonObject }),
]) satisfies z.ZodType<WireRow>;

/** The envelope of a push, or `null` when it is not one. The rows are not checked yet. */
export function parseEnvelope(json: JsonValue): PushEnvelope | null {
  const parsed = envelopeSchema.safeParse(json);
  return parsed.success ? parsed.data : null;
}

export interface CheckedRows {
  accepted: PushRequest['rows'];
  rejected: PushAnswer['rejected'];
}

/** Splits a batch into the rows that may be stored and the rows that go back with a reason. */
export function checkRows(rows: readonly SentRow[]): CheckedRows {
  const accepted: WireRow[] = [];
  const rejected: PushAnswer['rejected'] = [];
  for (const sent of rows) {
    const checked = checkRow(sent);
    if (checked.reason === null) {
      accepted.push(checked.row);
      continue;
    }
    rejected.push({ c: sent.c, id: sent.id, reason: checked.reason });
  }
  return { accepted, rejected };
}

type CheckedRow = { reason: null; row: WireRow } | { reason: RejectReason };

function checkRow(sent: SentRow): CheckedRow {
  const parsed = wireRowSchema.safeParse(sent);
  if (!parsed.success) return { reason: 'invalid' };

  const row = parsed.data;
  if (UNSTORABLE_TEXT.test(JSON.stringify([row.id, row.d, row.s]))) return { reason: 'bad-text' };
  // The review log is append-only: a mark undoes an answer, nothing deletes one.
  if (row.del) return row.c === 'reviews' ? { reason: 'insert-only' } : { reason: null, row };

  const reason = judgePayload({ collection: row.c, id: row.id, payload: row.p });
  return reason === null ? { reason, row } : { reason };
}

interface SentPayload {
  collection: SyncCollection;
  id: string;
  payload: JsonObject;
}

function judgePayload({ collection, id, payload }: SentPayload): RejectReason | null {
  // First, because `JSON.stringify` and Postgres both recurse.
  if (isDeeperThan(payload, MAX_NESTING)) return 'invalid';

  const text = JSON.stringify(payload);
  if (Buffer.byteLength(text, 'utf8') > ROW_BYTES[collection]) return 'too-large';
  if (UNSTORABLE_TEXT.test(text)) return 'bad-text';

  // `local` holds text from a dictionary the reader imported. It never leaves
  // the device (ADR-0013), so a client that sends it has a bug, and storing it
  // would hide that bug on our side.
  if (Object.hasOwn(payload, 'local')) return 'invalid';
  if (!payloadSchemas[collection].safeParse(payload).success) return 'invalid';
  // A course is judged as on the device, so what the server takes is what every other device can read.
  return courseRowRefusal({ ...payload, id });
}

function isDeeperThan(value: JsonValue, levels: number): boolean {
  if (!(value instanceof Object)) return false;
  if (levels === 0) return true;
  return Object.values(value).some((child) => isDeeperThan(child, levels - 1));
}
