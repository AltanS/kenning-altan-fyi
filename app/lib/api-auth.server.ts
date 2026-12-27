/**
 * The key check of the REST API routes. The token is an API key (`pnpm cli api-key create`).
 *
 * A KEY BELONGS TO NOBODY. It has one flag, `isSuperadmin`, and every route that is left asks for it.
 *
 * verifyApiKey does NOT filter revoked keys: this module checks revocation.
 */

import { z } from 'zod';

import {
  verifyApiKey,
  updateLastUsedAt,
  type SelectApiKeyPublic,
} from '#app/models/api-keys.server';

export interface ApiKeyAuth {
  apiKey: SelectApiKeyPublic;
}

/**
 * Throw a JSON error Response — use instead of `throw new Error` from loaders.
 */
export function jsonError(status: number, message: string): Response {
  return new Response(JSON.stringify({ error: message, code: String(status) }), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function extractBearerToken(request: Request): string | null {
  const header = request.headers.get('Authorization');
  if (!header?.startsWith('Bearer ')) return null;
  const token = header.slice('Bearer '.length).trim();
  return token.length > 0 ? token : null;
}

async function authenticate(request: Request): Promise<ApiKeyAuth> {
  const token = extractBearerToken(request);
  if (!token) {
    throw jsonError(401, 'unauthorized');
  }

  const apiKey = await verifyApiKey(token);
  if (!apiKey) {
    throw jsonError(401, 'unauthorized');
  }

  if (apiKey.revoked === true) {
    throw jsonError(403, 'api key has been revoked');
  }

  await updateLastUsedAt(apiKey.id);

  return { apiKey };
}

/** Throws 401 without a known key, and 403 for a revoked key or one that is not a superadmin key. */
export async function requireSuperadminApiKey(request: Request): Promise<ApiKeyAuth> {
  const auth = await authenticate(request);

  if (!auth.apiKey.isSuperadmin) {
    throw jsonError(403, 'this endpoint requires a superadmin API key');
  }

  return auth;
}

/**
 * Parse a JSON request body against the schema that describes the endpoint's
 * contract. This is the only place a route should decode a request body —
 * a malformed or non-conforming payload becomes the standard 400 envelope.
 */
export async function parseJsonBody<TValue>(
  request: Request,
  schema: z.ZodType<TValue>,
): Promise<TValue> {
  let raw;
  try {
    raw = await request.json();
  } catch {
    throw jsonError(400, 'invalid JSON body');
  }

  const result = schema.safeParse(raw);
  if (!result.success) {
    throw jsonError(400, z.prettifyError(result.error));
  }
  return result.data;
}
