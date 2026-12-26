/**
 * Express answers every app path with the one document that the build wrote.
 *
 * READ ONCE, AT THE START. A build is a folder that never changes while a server
 * runs. A server without it, or with a document that is not the one the build
 * described, must not start: every reader would get a page that cannot run.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import type { RequestHandler } from 'express';

import { isAppPath } from './contract';
import { POLICY_HEADER, shellPolicy } from './policy';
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
    res.type('html').send(html);
  };
}
