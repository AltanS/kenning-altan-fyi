/**
 * One request to `/api/v2/courses` from the browser. It says what went wrong in one word, and never passes on a
 * text of the server.
 */
import { z } from 'zod';

import { jsonValueSchema, type JsonValue } from '#app/lib/json';
import { EXPECTED_USER_HEADER, SYNC_HEADER, SYNC_VERSION } from '#app/lib/sync/wire';

/** `offline`: no answer came. `failed`: an answer that this build cannot use. */
export type Problem = 'offline' | 'failed' | 'not-found' | 'signed-out' | 'other-account' | 'outdated' | 'too-fast';

export interface Call {
  path: string;
  /** Present for a call that needs the session, and then the sync headers go with it. */
  userId?: number;
  /** Present for a POST. `null` is a POST with no body. */
  body?: JsonValue;
}

export type Reply = { ok: true; json: JsonValue } | { ok: false; problem: Problem; json: JsonValue };

export type Fetch = typeof globalThis.fetch;

const TIMEOUT_MS = 30_000;

const PROBLEMS: ReadonlyMap<number, Problem> = new Map([
  [401, 'signed-out'],
  [404, 'not-found'],
  [412, 'other-account'],
  [426, 'outdated'],
  [429, 'too-fast'],
]);

function requestOf({ userId, body }: Call): RequestInit {
  const headers = new Headers({ Accept: 'application/json' });
  if (userId !== undefined) {
    headers.set(SYNC_HEADER, String(SYNC_VERSION));
    headers.set(EXPECTED_USER_HEADER, String(userId));
  }
  if (body !== undefined && body !== null) headers.set('Content-Type', 'application/json');
  return {
    method: body === undefined ? 'GET' : 'POST',
    headers,
    body: body === undefined || body === null ? undefined : JSON.stringify(body),
    // A reader who only reads sends no cookie, so nobody is told who took which course.
    credentials: userId === undefined ? 'omit' : 'same-origin',
    redirect: 'manual',
    signal: AbortSignal.timeout(TIMEOUT_MS),
  };
}

const jsonTextSchema = z.string().transform((text, context): JsonValue => {
  try {
    return jsonValueSchema.parse(JSON.parse(text));
  } catch {
    context.addIssue({ code: 'custom', message: 'not JSON' });
    return z.NEVER;
  }
});

export async function send(call: Call, fetch: Fetch): Promise<Reply> {
  let response: Response;
  let text: string;
  try {
    response = await fetch(call.path, requestOf(call));
    text = await response.text();
  } catch {
    return { ok: false, problem: 'offline', json: null };
  }
  const read = jsonTextSchema.safeParse(text);
  const json = read.success ? read.data : null;
  if (!response.ok) return { ok: false, problem: PROBLEMS.get(response.status) ?? 'failed', json };
  return read.success ? { ok: true, json } : { ok: false, problem: 'failed', json };
}
