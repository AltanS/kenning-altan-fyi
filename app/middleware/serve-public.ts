/**
 * What the endpoints without a session do around their own work: the community list, one course, a report.
 *
 * AN ANSWER THAT MAY BE CACHED IS THE SAME BYTES FOR EVERYBODY. It is made from the address alone. No cookie is
 * read on the way, and `session-renewal.ts` adds none to it, or a cache could hand the session of one person to
 * the next.
 *
 * NOTHING HERE LOGS A PAYLOAD, for the reason in `app/middleware/sync/serve.ts`.
 */
import { createHash } from 'node:crypto';

import { createComponentLogger } from '#app/lib/logger';
import { describeFailure } from '#app/middleware/sync/serve';

const log = createComponentLogger('Public');

/** A course that was taken down is gone from every cache after this time, so it must stay short. */
const CACHE_SECONDS = 300;

export interface PublicRoute {
  request: Request;
  method: 'GET' | 'POST';
  answer: () => Promise<Response>;
}

/** Checks the method, runs the route, and turns an unexpected failure into a 500 in JSON. */
export async function servePublic({ request, method, answer }: PublicRoute): Promise<Response> {
  const asked = request.method === 'HEAD' ? 'GET' : request.method;
  if (asked !== method) return freshJson({ error: 'method-not-allowed' }, { status: 405, headers: { Allow: method } });
  try {
    return await answer();
  } catch (cause) {
    log.error('A public request failed', { route: new URL(request.url).pathname, ...describeFailure(cause) });
    return freshJson({ error: 'server-error' }, { status: 500 });
  }
}

/** An answer that nobody may keep: every refusal, and the answer to a report. */
export function freshJson<TBody extends object>(body: TBody, init: { status?: number; headers?: Record<string, string> } = {}): Response {
  return Response.json(body, { status: init.status ?? 200, headers: { ...init.headers, 'Cache-Control': 'no-store' } });
}

/** An answer that every cache may keep for some minutes. Whoever has it already gets a 304 without a body. */
export function cacheableJson<TBody extends object>({ request, body }: { request: Request; body: TBody }): Response {
  const text = JSON.stringify(body);
  const tag = createHash('sha256').update(text).digest('base64url').slice(0, 22);
  // Weak, because the server compresses the body on the way out.
  const headers = { 'Cache-Control': `public, max-age=${CACHE_SECONDS}`, ETag: `W/"${tag}"` };
  if (knownTags(request).includes(`"${tag}"`)) return new Response(null, { status: 304, headers });
  return new Response(text, { headers: { ...headers, 'Content-Type': 'application/json; charset=utf-8' } });
}

function knownTags(request: Request): string[] {
  const sent = request.headers.get('If-None-Match') ?? '';
  return sent.split(',').map((tag) => tag.trim().replace(/^W\//, ''));
}
