/**
 * Express middleware that keeps `/api/v1/*` a JSON API on the way to a refusal too.
 *
 * It asks for a well-formed `Authorization: Bearer <token>` header and answers 401 in JSON without one. It does
 * NOT check the key: every route does that itself, so each can say what kind of key it wants.
 *
 * See `.adr/0001-cli-wraps-the-api.md`.
 */

import type { NextFunction, Request, Response } from 'express';
import { z } from 'zod';

import { ENDED_ROUTES } from '#app/lib/ended-routes';

const API_V1_PREFIX = '/api/v1/';

/** The session cookie is the credential here. The route answers its own 401, in the same shape. */
const SESSION_AUTH_PREFIX = '/api/v1/sync/';

/** What has ended says so to everybody. A 401 would send somebody looking for a key that does not help. */
const ENDED_PATHS: ReadonlySet<string> = new Set(ENDED_ROUTES.map(({ path }) => path));

/** A well-formed `Authorization: Bearer <token>` header. */
const bearerHeaderSchema = z.string().regex(/^Bearer\s+\S+/i);

/**
 * Whether a path is one this guard demands a bearer token for.
 *
 * Pure, so that the whole policy can be tested without Express.
 *
 * @param path the request path, as Express reports it.
 */
export function requiresBearerToken(path: string): boolean {
  if (!path.startsWith(API_V1_PREFIX)) return false;
  return !path.startsWith(SESSION_AUTH_PREFIX) && !ENDED_PATHS.has(path);
}

export function apiJsonMiddleware(req: Request, res: Response, next: NextFunction): void {
  if (!requiresBearerToken(req.path)) {
    next();
    return;
  }
  if (!bearerHeaderSchema.safeParse(req.headers.authorization).success) {
    res.status(401).json({
      error: 'unauthorized: missing or invalid Authorization header, provide "Authorization: Bearer <api-key>"',
    });
    return;
  }
  next();
}
