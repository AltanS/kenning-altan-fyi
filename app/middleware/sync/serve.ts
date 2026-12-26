/**
 * What every `/api/v2/` sync route does before and after its own work.
 *
 * THE ORDER OF THE CHECKS IS THE CONTRACT (`app/lib/sync/wire.ts`), because the
 * client acts on the status alone: method, protocol version, session, expected
 * account, request limit, and only then the body. A device whose data belongs to
 * one account must hear 412 before anything of another account is read or
 * written, and an app that is too old must hear 426 even when it is signed out.
 *
 * EVERY ANSWER CARRIES THE SYNC HEADER, a failure included. A client that does
 * not find it concludes that it is talking to an older server and waits, which
 * is the right reading of a 404 page from a container that has not been replaced
 * yet and the wrong one of our own 500.
 *
 * NOTHING HERE LOGS A PAYLOAD. A Postgres error can quote the row it refused in
 * its `detail` and `where` fields, and the row is what a person typed. So the
 * log line carries the route and the SQLSTATE code, never the error object.
 */
import { z } from 'zod';

import type { JsonObject } from '#app/lib/json';
import { createComponentLogger } from '#app/lib/logger';
import { readExpectedUser } from '#app/lib/sync/expected-user';
import { SYNC_HEADER, SYNC_LIMITS, SYNC_VERSION } from '#app/lib/sync/wire';
import { resolveUser } from '#app/middleware/auth';
import { spendRequest } from '#app/middleware/rate-limit';

const log = createComponentLogger('SyncV2');

const MINUTE_MS = 60_000;

/** The account a request may read and write. It comes from the session and never from the request. */
export interface SyncCaller {
  userId: number;
}

export interface SyncRoute {
  request: Request;
  method: 'GET' | 'POST';
  answer: (caller: SyncCaller) => Promise<Response>;
}

/** What {@link syncJson} accepts besides the body. */
export interface SyncAnswerInit {
  status?: number;
  headers?: Record<string, string>;
}

/** One JSON answer with the two headers that every v2 answer carries. */
export function syncJson<TBody extends object>(body: TBody, init: SyncAnswerInit = {}): Response {
  return Response.json(body, {
    status: init.status ?? 200,
    headers: { ...init.headers, [SYNC_HEADER]: String(SYNC_VERSION), 'Cache-Control': 'no-store' },
  });
}

/** Runs the checks, then the route, and turns an unexpected failure into a 500 that the client retries. */
export async function serveSync({ request, method, answer }: SyncRoute): Promise<Response> {
  try {
    const admitted = await admit({ request, method });
    if (admitted instanceof Response) return admitted;
    return await answer(admitted);
  } catch (cause) {
    log.error('A sync request failed', { route: new URL(request.url).pathname, ...describeFailure(cause) });
    return syncJson({ error: 'server-error' }, { status: 500 });
  }
}

/** The caller, or the answer that refuses the request. */
async function admit({ request, method }: Pick<SyncRoute, 'request' | 'method'>): Promise<SyncCaller | Response> {
  if (request.method !== method) {
    return syncJson({ error: 'method-not-allowed' }, { status: 405, headers: { Allow: method } });
  }
  if (request.headers.get(SYNC_HEADER) !== String(SYNC_VERSION)) {
    return syncJson({ error: 'client-too-old' }, { status: 426 });
  }

  const user = await resolveUser(request);
  if (user === null) return syncJson({ error: 'unauthorized' }, { status: 401 });

  // A missing header is refused like a wrong one. Version 1 lets it pass for the
  // tabs that were open before the header existed. Every v2 client sends it.
  const expected = readExpectedUser(request.headers);
  if (expected.kind !== 'user' || expected.userId !== user.id) {
    return syncJson({ error: 'account-mismatch' }, { status: 412 });
  }

  const retryAfter = spendRequest({
    key: `sync:${user.id}`,
    limit: SYNC_LIMITS.requestsPerMinute,
    windowMs: MINUTE_MS,
  });
  if (retryAfter !== null) {
    return syncJson({ error: 'too-fast' }, { status: 429, headers: { 'Retry-After': String(retryAfter) } });
  }
  return { userId: user.id };
}

/** An error that Postgres raised. Only its code is safe to log, see the header of this file. */
const postgresErrorSchema = z.object({ code: z.string().regex(/^[0-9A-Z]{5}$/) });

/** What a log line may say about a failure. */
export function describeFailure(cause: unknown): JsonObject {
  const fromPostgres = postgresErrorSchema.safeParse(cause);
  if (fromPostgres.success) return { sqlState: fromPostgres.data.code };
  if (cause instanceof Error) return { reason: `${cause.name}: ${cause.message}` };
  return { reason: 'a value that is not an Error was thrown' };
}
