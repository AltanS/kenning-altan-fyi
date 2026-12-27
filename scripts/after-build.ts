/**
 * The last step of `pnpm build`, after `react-router build`.
 *
 * The build has written `/` as a static document. This step tells the two that
 * hand it out, the server and the service worker, what they have to know:
 *
 *   build/shell.html            the document with the facts of this build written in,
 *                               OUTSIDE the public folder, so the only way to it is
 *                               the route with its policy
 *   build/shell.json            its digest, the hashes of its inline scripts, the
 *                               app paths and the stamp of the build
 *   build/door.html             the document of a door, also outside: its policy depends on
 *                               its address
 *   build/client/precache.json  the files the service worker keeps
 *   build/client/sw.js          gets the same facts written in
 */
import { existsSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve, sep } from 'node:path';

import { describeShell, doorDocument, gateFileOf, type ShellFile } from '#app/lib/shell/shell-file';
import {
  choosePrecachedFiles,
  fillServiceWorker,
  MAX_PRECACHED_BYTES,
  type BuiltFile,
  type PrecacheManifest,
} from './build-precache';
import { fillDocument } from './document-facts';

const BUILD_DIRECTORY = resolve(import.meta.dirname, '..', 'build');
const CLIENT_DIRECTORY = join(BUILD_DIRECTORY, 'client');

/** Reads a file of the build, or says which earlier step did not do its work. */
function readBuilt(path: string): string {
  if (!existsSync(path)) throw new Error(`${path} does not exist. Run this step through \`pnpm build\`.`);
  return readFileSync(path, 'utf8');
}

function listClientFiles(): BuiltFile[] {
  return readdirSync(CLIENT_DIRECTORY, { recursive: true, encoding: 'utf8' })
    .map((relative) => ({ relative, stats: statSync(join(CLIENT_DIRECTORY, relative)) }))
    .filter(({ stats }) => stats.isFile())
    .map(({ relative, stats }) => ({ path: `/${relative.split(sep).join('/')}`, bytes: stats.size }));
}

function writeJson(path: string, value: ShellFile | PrecacheManifest): void {
  writeFileSync(path, `${JSON.stringify(value)}\n`, 'utf8');
}

const builtDocument = join(CLIENT_DIRECTORY, 'index.html');
const workerPath = join(CLIENT_DIRECTORY, 'sw.js');
const unfilled = readBuilt(builtDocument);
const workerSource = readBuilt(workerPath);

const { assets, tooLarge } = choosePrecachedFiles(listClientFiles());
if (assets.length === 0) throw new Error(`No file to keep under ${CLIENT_DIRECTORY}.`);
const html = fillDocument({ html: unfilled, files: assets });
for (const { path, bytes } of tooLarge) {
  // The app cannot start offline without a file that its own document names.
  if (html.includes(path)) throw new Error(`The document loads ${path}, which is over ${MAX_PRECACHED_BYTES} bytes.`);
  console.warn(`[after-build] ${path} has ${bytes} bytes and is not kept for offline use.`);
}

const shell = describeShell({ html, files: assets });
const door = doorDocument(gateFileOf(assets));
writeFileSync(join(BUILD_DIRECTORY, 'door.html'), door, 'utf8');
writeFileSync(workerPath, fillServiceWorker({ source: workerSource, shell, doorDocument: door }), 'utf8');
writeJson(join(CLIENT_DIRECTORY, 'precache.json'), { version: 1, stamp: shell.stamp, assets } satisfies PrecacheManifest);
writeJson(join(BUILD_DIRECTORY, 'shell.json'), shell);
writeFileSync(join(BUILD_DIRECTORY, 'shell.html'), html, 'utf8');
rmSync(builtDocument);
console.log(`[after-build] stamp ${shell.stamp}, ${assets.length} files for offline use`);
