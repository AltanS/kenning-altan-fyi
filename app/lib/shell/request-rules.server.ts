/**
 * The small rules of `server.ts` that hold for many addresses. Each one is one
 * Express middleware.
 */
import type { NextFunction, Request, RequestHandler, Response } from 'express';

import { addressWithoutTrailingSlash, reloadTarget, type RequestAddress } from './addresses';
import { ISOLATION_HEADER, RELOAD_HINT_HEADERS } from './contract';

/** The path and the query of a request. A query without its question mark would make two addresses equal. */
function addressOf(req: Request): RequestAddress {
  const queryStart = req.originalUrl.indexOf('?');
  return {
    method: req.method,
    path: req.path,
    search: queryStart === -1 ? '' : req.originalUrl.slice(queryStart),
  };
}

/** The isolation header on EVERY response, so this has to be the first middleware. See the contract for why. */
export function isolate(_req: Request, res: Response, next: NextFunction): void {
  res.setHeader(ISOLATION_HEADER.name, ISOLATION_HEADER.value);
  next();
}

/** One page has one address: `/practice/` moves to `/practice`. */
export function dropTrailingSlash(req: Request, res: Response, next: NextFunction): void {
  const target = addressWithoutTrailingSlash(addressOf(req));
  if (target === null) {
    next();
    return;
  }
  res.redirect(301, target);
}

/**
 * How long an old tab waits for the hint.
 *
 * WITHOUT THE WAIT THE READER LOSES A WORD. The old build answers a tap first and
 * writes to IndexedDB after it, and in between it asks for route data. A hint
 * that comes at once loads the new document while that write is open, and the
 * browser drops the write. In Chrome on a fast computer 4 of 20 new lists were
 * lost, every time with a reload within 75 ms. A slow phone needs much longer.
 *
 * It must stay under 3 seconds: the old service worker gives up on route data
 * after that when the network looked down a moment before.
 */
export const OLD_TAB_HOLD_MS = 1500;

/** Sends a tab of an older build to the new document instead of an error. See `addresses.ts`. */
export function guideOldTabs(req: Request, res: Response, next: NextFunction): void {
  const target = reloadTarget(addressOf(req));
  if (target === null) {
    next();
    return;
  }
  res.setHeader(RELOAD_HINT_HEADERS.redirect, target);
  res.setHeader(RELOAD_HINT_HEADERS.status, '302');
  res.setHeader(RELOAD_HINT_HEADERS.reloadDocument, 'true');
  res.setHeader('Cache-Control', 'no-store');
  res.status(204);
  setTimeout(() => res.end(), OLD_TAB_HOLD_MS);
}

/**
 * Hands a request to the HTTP logger with the query cut off.
 *
 * A QUERY IS NEVER IN A LOG LINE. Old addresses hold typed text in it, and the
 * links in our mails hold a token. The path is enough to see what is going on.
 *
 * The logger gets a view of the request, not the request: everything after it
 * still needs the query. Both names have to be covered, the logger prefers
 * `originalUrl` when Express has set it.
 */
export function logWithoutQuery(httpLogger: RequestHandler): RequestHandler {
  return (req, res, next) => {
    const [path = '/'] = req.originalUrl.split('?');
    const view: Request = Object.create(req, { url: { value: path }, originalUrl: { value: path } });
    httpLogger(view, res, next);
  };
}
