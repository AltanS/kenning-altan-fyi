/**
 * Express answers every app path with the one document that the build wrote, and
 * serves the scripts it names.
 *
 * READ ONCE, AT THE START. A build is a folder that never changes while a server
 * runs. A server without it, or with a document that is not the one the build
 * described, must not start: every reader would get a page that cannot run.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import express, { type Request, type RequestHandler } from 'express';

import { doorPolicy, GATE_FILE, GATE_PARAM, gatePolicy } from '#app/lib/ai/model/gate-rpc';
import { isAppPath } from './contract';
import { assetPolicy, CLOSED_POLICY, POLICY_HEADER, shellPolicy } from './policy';
import { shellFileSchema } from './shell-file';

export interface BuiltShell {
  html: string;
  /** The value of the policy header that belongs to these bytes. */
  policy: string;
  etag: string;
}

/** Reads what `scripts/after-build.ts` wrote. */
export function readBuiltShell(buildDirectory: string): BuiltShell {
  const html = readFileSync(join(buildDirectory, 'shell.html'), 'utf8');
  const shell = shellFileSchema.parse(JSON.parse(readFileSync(join(buildDirectory, 'shell.json'), 'utf8')));
  const digest = createHash('sha256').update(html, 'utf8').digest('hex');
  if (digest !== shell.sha256) throw new Error(`${buildDirectory}/shell.html is not the document of shell.json. Build again.`);
  return { html, policy: shellPolicy(shell.scriptHashes), etag: `"${shell.sha256}"` };
}

/**
 * `no-cache` means "ask before you use it", not "do not keep it". After a deploy
 * an old document would name files that are gone, and an unchanged one costs a 304.
 */
export function serveShell({ html, policy, etag }: BuiltShell): RequestHandler {
  return (req, res, next) => {
    const isRead = req.method === 'GET' || req.method === 'HEAD';
    if (!isRead || !isAppPath(req.path)) {
      next();
      return;
    }
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('ETag', etag);
    res.setHeader(POLICY_HEADER, policy);
    // An old link can still hold typed text, `/?q=Haus`. The first request has to carry it, the ones after it do not.
    res.setHeader('Referrer-Policy', 'strict-origin');
    res.type('html').send(html);
  };
}

/** What stands behind `?to=`. null: there is none. Two of them would be a riddle, so the first one counts, as in sw.js. */
function targetOf(req: Request): string | null {
  return new URL(req.originalUrl, 'http://localhost').searchParams.get(GATE_PARAM);
}

/**
 * The scripts, styles and pictures of a build. Each name holds a hash of its
 * content, so a browser never has to ask again. A gate is the exception: its
 * policy belongs to its address, and a kept answer would keep the old one.
 */
export function serveAssets(buildDirectory: string): RequestHandler {
  const files = express.static(join(buildDirectory, 'client/assets'), {
    immutable: true,
    maxAge: '1y',
    // Some of the scripts are workers, and a worker takes its policy from its own file.
    setHeaders: (res, path) => {
      if (!GATE_FILE.test(path)) {
        res.setHeader(POLICY_HEADER, assetPolicy(path));
        return;
      }
      res.setHeader(POLICY_HEADER, gatePolicy(targetOf(res.req) ?? '') ?? CLOSED_POLICY);
      res.setHeader('Cache-Control', 'no-store');
    },
  });
  return (req, res, next) => {
    const target = GATE_FILE.test(req.path) ? targetOf(req) : null;
    if (target !== null && gatePolicy(target) === null) {
      res.status(400).end();
      return;
    }
    files(req, res, next);
  };
}

/** The document of a door, with the policy that its address asks for. An address that no door may reach gets no document. */
export function serveDoor(html: string): RequestHandler {
  return (req, res) => {
    const policy = doorPolicy(targetOf(req) ?? '');
    if (policy === null) {
      res.status(400).end();
      return;
    }
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader(POLICY_HEADER, policy);
    res.type('html').send(html);
  };
}
