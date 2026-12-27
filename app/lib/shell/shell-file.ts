/**
 * `build/shell.json`: what the server and the service worker must know about the
 * one static document of this build.
 *
 * `scripts/after-build.ts` writes it after the prerender, and `server.ts` reads
 * it once at its start. Both sides use this file, so the format cannot differ.
 *
 * THE HASHES ARE TAKEN FROM THE BUILT FILE, not from the source of the scripts.
 * React Router writes inline scripts of its own into the document, and only the
 * built file has them all.
 */
import { createHash } from 'node:crypto';

import { z } from 'zod';

import { GATE_FILE } from '#app/lib/ai/model/gate-rpc';
import { appPathPattern } from './contract';
import { POLICY_HEADER, shellPolicy } from './policy';

/** Hex characters of the digest kept as the stamp. Twelve is plenty to tell two builds apart. */
const STAMP_LENGTH = 12;

/** Every `<script>` without a `src`. */
const INLINE_SCRIPT = /<script(?![^>]*\ssrc=)[^>]*>([\s\S]*?)<\/script>/g;

export const shellFileSchema = z.object({
  version: z.literal(1),
  /** Names this build. It covers the document, its policy and the list of files: a change in one gives a new worker. */
  stamp: z.string().regex(/^[0-9a-f]{12}$/),
  /** Of the document. The service worker keeps the document only when it has this digest. */
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
  /** In the form a policy header takes, quotes included. */
  scriptHashes: z.array(z.string().regex(/^'sha256-[A-Za-z0-9+/]{43}='$/)).min(1),
  /** Source text of the regular expression that matches an app path. */
  appPaths: z.string().min(1),
});

export type ShellFile = z.infer<typeof shellFileSchema>;

function hexDigest(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

/** The `'sha256-...'` source of one inline script, as a policy header takes it. */
export function scriptHash(source: string): string {
  return `'sha256-${createHash('sha256').update(source, 'utf8').digest('base64')}'`;
}

/** The file of the gate among the files of a build. Without it no model but the one on this device could answer. */
export function gateFileOf(files: readonly string[]): string {
  const [file, ...more] = files.filter((path) => GATE_FILE.test(path));
  if (file === undefined || more.length > 0) throw new Error(`The build has ${more.length === 0 ? 'no' : 'more than one'} file for the gate.`);
  return file;
}

/** The document of a door (app/lib/ai/model/door.ts). It is one script, the file of the gate, in a frame that nobody sees. */
export function doorDocument(script: string): string {
  return `<!doctype html><html lang="en"><meta charset="utf-8"><title>Kenning</title><script type="module" src="${script}"></script></html>\n`;
}

/**
 * Describe the built document.
 *
 * PURE. It throws on a document with no inline script: React Router always
 * writes some, so none means the file is not the document this step expects.
 *
 * @param html The prerendered document, exactly as it is on the disk.
 * @param files The files the service worker keeps, in any order.
 */
export function describeShell({ html, files }: { html: string; files: readonly string[] }): ShellFile {
  const scriptHashes = [...new Set([...html.matchAll(INLINE_SCRIPT)].map((match) => scriptHash(match[1] ?? '')))];
  if (scriptHashes.length === 0) throw new Error('The built document has no inline script. Is it the shell?');

  const sha256 = hexDigest(html);
  // The service worker keeps the document with its headers, so a new policy over the same bytes is a new build too.
  const policy = `${POLICY_HEADER}: ${shellPolicy(scriptHashes)}`;
  const stamp = hexDigest([...files.toSorted(), sha256, policy].join('\n')).slice(0, STAMP_LENGTH);
  return { version: 1, stamp, sha256, scriptHashes, appPaths: appPathPattern() };
}
