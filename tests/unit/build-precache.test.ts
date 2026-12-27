/**
 * Guard: the file list the service worker downloads on install.
 *
 * WHY THIS IS WORTH A TEST. The list is what the app needs to open offline. A
 * chunk missing from it paints the page and then cannot start, and nothing in a
 * build, a typecheck or a lint run notices. The other direction costs the reader:
 * a translation engine that slips into the list is downloaded by everybody,
 * unasked, on every new build.
 *
 * The stamp that names a build is in `shell/shell-file.test.ts`.
 *
 * Both functions are pure and take plain data, so there is no disk, no build
 * and no clock here.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { describeShell, doorDocument } from '#app/lib/shell/shell-file';
import { choosePrecachedFiles, fillServiceWorker, MAX_PRECACHED_BYTES, type BuiltFile } from '../../scripts/build-precache';

const built = (path: string, bytes = 1000): BuiltFile => ({ path, bytes });

/** A small but realistic build output: hashed chunks, static files, and the files that must stay out. */
const BUILD_FILES = [
  '/sw.js',
  '/precache.json',
  '/assets/entry.client-AAAA1111.js',
  '/assets/offline-BBBB2222.js',
  '/assets/manifest-cccc3333.js',
  '/assets/root-DDDD4444.css',
  '/icons/icon-192.png',
  '/fonts/bricolage-grotesque-latin-var.woff2',
  '/manifest.webmanifest',
  '/favicon.svg',
  '/favicon.ico',
  '/.well-known/security.txt',
  '/robots.txt',
  '/packs/en-de.3f2a9c1d.bin',
].map((path) => built(path));

describe('choosePrecachedFiles', () => {
  it('lists every asset, icon, font and root file the app needs, sorted', () => {
    assert.deepEqual(choosePrecachedFiles(BUILD_FILES).assets, [
      '/assets/entry.client-AAAA1111.js',
      '/assets/manifest-cccc3333.js',
      '/assets/offline-BBBB2222.js',
      '/assets/root-DDDD4444.css',
      '/favicon.ico',
      '/favicon.svg',
      '/fonts/bricolage-grotesque-latin-var.woff2',
      '/icons/icon-192.png',
      '/manifest.webmanifest',
    ]);
  });

  it('never lists a pack, which a reader downloads on purpose', () => {
    const { assets, tooLarge } = choosePrecachedFiles([built('/packs/en-de.3f2a9c1d.bin', 90_000_000), built('/assets/a.js')]);
    assert.deepEqual(assets, ['/assets/a.js']);
    assert.deepEqual(tooLarge, []);
  });

  it('names a file above the limit instead of listing it', () => {
    const engine = built('/assets/engine-1.wasm', MAX_PRECACHED_BYTES + 1);
    const { assets, tooLarge } = choosePrecachedFiles([engine, built('/assets/a.js', MAX_PRECACHED_BYTES)]);
    assert.deepEqual(assets, ['/assets/a.js']);
    assert.deepEqual(tooLarge, [engine]);
  });

  it('does not list a bare directory prefix as a file, and drops duplicates', () => {
    const files = ['/assets/', '/icons/', '/assets/b.js', '/assets/a.js', '/assets/b.js'].map((path) => built(path));
    assert.deepEqual(choosePrecachedFiles(files).assets, ['/assets/a.js', '/assets/b.js']);
  });
});

describe('fillServiceWorker', () => {
  const shell = describeShell({ html: '<script>start()</script>', files: ['/assets/a.js'] });
  const door = doorDocument('/assets/gate.worker-1.js');

  it('writes this build into the real worker, and leaves no placeholder', () => {
    const source = readFileSync(new URL('../../public/sw.js', import.meta.url), 'utf8');
    const filled = fillServiceWorker({ source, shell, doorDocument: door });
    assert.ok(!filled.includes('__BUILD__'));
    assert.ok(filled.includes(shell.stamp));
    assert.ok(filled.includes(shell.sha256));
  });

  it('fails loudly when the placeholder is missing or appears twice', () => {
    assert.throws(() => fillServiceWorker({ source: 'const BUILD = {};', shell, doorDocument: door }), /once/);
    assert.throws(() => fillServiceWorker({ source: "'__BUILD__' '__BUILD__'", shell, doorDocument: door }), /once/);
  });
});
