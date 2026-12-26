/**
 * The requests of the sync client, and what each answer means (the table in wire.ts).
 *
 * The cookie says who asks, and script cannot read it. Every request also names the account whose rows
 * this device holds, and the server refuses it when those are two people.
 */
import { z } from 'zod';

import { jsonValueSchema, type JsonValue } from '#app/lib/json';
import { LANGS } from '#app/lib/lang';
import { deviceClock, type DeviceClock } from '#app/lib/store/clock';
import {
  EXPECTED_USER_HEADER,
  SYNC_COLLECTIONS,
  SYNC_HEADER,
  SYNC_LIMITS,
  SYNC_PATHS,
  SYNC_VERSION,
  type CarryOverAnswer,
  type HeadwordLanguagesAnswer,
  type PullAnswer,
  type PullQuery,
  type PushAnswer,
  type PushRequest,
  type SyncFailure,
} from '#app/lib/sync/wire';
import { SyncFailed } from './sync-failed';

export interface OldDocument {
  version: number;
  document: JsonValue;
}

export interface SyncHttp {
  carryOver(): Promise<CarryOverAnswer>;
  pull(query: PullQuery): Promise<PullAnswer>;
  push(request: PushRequest): Promise<PushAnswer>;
  headwordLanguages(ids: string[]): Promise<HeadwordLanguagesAnswer>;
  /** The document of the old build. null when this account has none. */
  oldDocument(): Promise<OldDocument | null>;
}

export interface SyncHttpOptions {
  userId: number;
  /** Ends every request, when the session ends. */
  signal: AbortSignal;
  fetch?: typeof globalThis.fetch;
  /** Every answer of the server says what time it is. */
  clock?: Pick<DeviceClock, 'learnFrom'>;
}

/** A phone that lost its network can leave a request open for minutes. */
const TIMEOUT_MS = 30_000;

const seenSchema = z.record(z.string(), z.array(z.number()));
const wireHead = { c: z.enum(SYNC_COLLECTIONS), id: z.string(), l: z.number(), d: z.string(), u: z.number(), s: seenSchema.optional(), seq: z.number() };
const pullSchema = z.object({
  epoch: z.string().nullable(),
  rows: z.array(
    z.discriminatedUnion('del', [
      z.object({ ...wireHead, del: z.literal(true), p: z.null() }),
      z.object({ ...wireHead, del: z.literal(false), p: z.record(z.string(), jsonValueSchema) }),
    ]),
  ),
  cursor: z.number(),
  more: z.boolean(),
  blobVersion: z.number(),
}) satisfies z.ZodType<PullAnswer>;

const pushSchema = z.object({
  epoch: z.string(),
  before: z.number(),
  after: z.number(),
  rejected: z.array(
    z.object({
      c: z.enum(SYNC_COLLECTIONS),
      id: z.string(),
      reason: z.enum(['invalid', 'too-large', 'bad-text', 'insert-only']),
    }),
  ),
}) satisfies z.ZodType<PushAnswer>;

const carryOverSchema = z.object({ state: z.enum(['copied', 'already']), rows: z.number() }) satisfies z.ZodType<CarryOverAnswer>;
const languagesSchema = z.object({ languages: z.record(z.string(), z.enum(LANGS)) }) satisfies z.ZodType<HeadwordLanguagesAnswer>;
const oldDocumentSchema = z.object({ blobVersion: z.number(), payload: jsonValueSchema });
const refusalSchema = z.object({ error: z.string() });

export function createSyncHttp({ userId, signal, fetch = globalThis.fetch, clock = deviceClock }: SyncHttpOptions): SyncHttp {
  async function send({ path, method, body }: Request): Promise<Response> {
    const headers = new Headers({ [SYNC_HEADER]: String(SYNC_VERSION), [EXPECTED_USER_HEADER]: String(userId) });
    if (body !== undefined) headers.set('Content-Type', 'application/json');
    try {
      return await fetch(path, {
        method,
        headers,
        body: JSON.stringify(body),
        credentials: 'same-origin',
        cache: 'no-store',
        // A redirect leads to the sign-in page. Followed, it would come back as a page with status 200.
        redirect: 'manual',
        signal: AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_MS)]),
      });
    } catch (cause) {
      throw new SyncFailed({ failure: 'retry-later', message: `No answer from ${path}.`, cause });
    }
  }

  async function ask<T>({ schema, ...request }: Request & { schema: z.ZodType<T> }): Promise<T> {
    const response = await send(request);
    // Not from a hotel's sign-in page.
    if (response.headers.has(SYNC_HEADER)) clock.learnFrom(response);
    const failure = await failureOf(response);
    if (failure !== null) throw refusal({ path: request.path, response, failure });
    return readAnswer({ path: request.path, response, schema });
  }

  return {
    carryOver: () => ask({ path: SYNC_PATHS.carryOver, method: 'POST', schema: carryOverSchema }),
    pull: ({ since, epoch, limit = SYNC_LIMITS.pullRows }) => {
      const query = new URLSearchParams({ since: String(since), epoch: epoch ?? '', limit: String(limit) });
      return ask({ path: `${SYNC_PATHS.pull}?${query.toString()}`, method: 'GET', schema: pullSchema });
    },
    push: (request) => ask({ path: SYNC_PATHS.push, method: 'POST', body: request, schema: pushSchema }),
    headwordLanguages: (ids) => ask({ path: SYNC_PATHS.headwordLanguages, method: 'POST', body: { ids }, schema: languagesSchema }),
    oldDocument: async () => {
      const path = SYNC_PATHS.blobV1;
      const response = await send({ path, method: 'GET' });
      // This route is older than the sync header, so its status alone has to do.
      if (response.status === 404) return null;
      if (!response.ok) throw refusal({ path, response, failure: failureOfStatus(response) });
      const { blobVersion, payload } = await readAnswer({ path, response, schema: oldDocumentSchema });
      return { version: blobVersion, document: payload };
    },
  };
}

interface Request {
  path: string;
  method: 'GET' | 'POST';
  body?: PushRequest | { ids: string[] };
}

/** null when the answer is one of the sync server and says that the work is done. */
async function failureOf(response: Response): Promise<SyncFailure | null> {
  // A proxy answers for a server that is starting, and the proxy does not know the sync header.
  if (response.type === 'opaqueredirect' || response.status >= 500) return failureOfStatus(response);
  const isJson = response.headers.get('Content-Type')?.includes('application/json') === true;
  if (!isJson || !response.headers.has(SYNC_HEADER)) return 'server-too-old';
  if (response.ok) return null;
  if (response.status !== 413) return failureOfStatus(response);
  const { error } = await readAnswer({ path: 'push', response, schema: refusalSchema });
  return error === 'account-full' ? 'account-full' : 'body-too-large';
}

function failureOfStatus(response: Response): SyncFailure {
  if (response.type === 'opaqueredirect') return 'expired';
  if (response.status >= 500) return 'retry-later';
  return FAILURE_BY_STATUS.get(response.status) ?? 'client-bug';
}

const FAILURE_BY_STATUS: ReadonlyMap<number, SyncFailure> = new Map([
  [401, 'expired'],
  [404, 'server-too-old'],
  [405, 'server-too-old'],
  [409, 'epoch-changed'],
  [412, 'other-account'],
  [426, 'client-too-old'],
  [429, 'too-fast'],
]);

function retryAfterMs(response: Response): number | null {
  const seconds = Number(response.headers.get('Retry-After') ?? Number.NaN);
  return Number.isFinite(seconds) ? seconds * 1000 : null;
}

function refusal({ path, response, failure }: { path: string; response: Response; failure: SyncFailure }): SyncFailed {
  return new SyncFailed({ failure, message: `${path} answered ${response.status}.`, waitMs: retryAfterMs(response) });
}

async function readAnswer<T>({ path, response, schema }: { path: string; response: Response; schema: z.ZodType<T> }): Promise<T> {
  let text: string;
  try {
    text = await response.text();
  } catch (cause) {
    throw new SyncFailed({ failure: 'retry-later', message: `The answer of ${path} broke off.`, cause });
  }
  try {
    return schema.parse(JSON.parse(text));
  } catch (cause) {
    throw new SyncFailed({ failure: 'client-bug', message: `${path} answered in an unknown shape.`, cause });
  }
}
