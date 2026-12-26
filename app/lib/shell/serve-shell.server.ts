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

import express, { type RequestHandler } from 'express';

import { isAppPath } from './contract';
import { assetPolicy, POLICY_HEADER, shellPolicy } from './policy';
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

/**
 * The scripts, styles and pictures of a build. Each name holds a hash of its
 * content, so a browser never has to ask again.
 */
export function serveAssets(buildDirectory: string): RequestHandler {
  return express.static(join(buildDirectory, 'client/assets'), {
    immutable: true,
    maxAge: '1y',
    // Some of the scripts are workers, and a worker takes its policy from its own file.
    setHeaders: (res, path) => {
      res.setHeader(POLICY_HEADER, assetPolicy(path));
    },
  });
}
