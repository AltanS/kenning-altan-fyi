/**
 * Which files of a build the service worker keeps, and what is written into the
 * worker file. Used by `after-build.ts`.
 *
 * WHY THE LIST IS COMPUTED AND NOT WRITTEN BY HAND. The route chunks have
 * content hashes in their names, so the list changes on nearly every build. A
 * hand-kept list rots on the first deploy, and a worker that misses a chunk
 * paints the page and cannot start it offline.
 *
 * Every function here is pure. The disk is `after-build.ts`'s business.
 */
import { RULES_FOR_SERVICE_WORKER } from '#app/lib/ai/model/gate-rpc';
import { PACKS_CACHE, PACKS_PATH } from '#app/lib/packs/manifest';
import { ISOLATION_HEADER } from '#app/lib/shell/contract';
import { POLICY_HEADER } from '#app/lib/shell/policy';
import type { ShellFile } from '#app/lib/shell/shell-file';

/** The one literal in `public/sw.js` that the build replaces. It appears there once, in quotes. */
const BUILD_PLACEHOLDER = "'__BUILD__'";

/** Directories whose files are kept. A pack is never in one of them: readers download packs on purpose. */
const PRECACHED_PREFIXES = ['/assets/', '/icons/', '/fonts/'];

/** Single files at the root that are kept. Nothing else at the root is. */
const PRECACHED_ROOT_FILES = new Set(['/manifest.webmanifest', '/favicon.svg', '/favicon.ico']);

/**
 * The largest file that every reader downloads unasked. Anything above it is a
 * translation engine or a model that slipped into the bundle.
 */
export const MAX_PRECACHED_BYTES = 1_000_000;

/** One file of the client build, as a URL path with a leading slash. */
export interface BuiltFile {
  path: string;
  bytes: number;
}

/** What `precache.json` holds. `version` is for the worker to refuse a format it does not know. */
export interface PrecacheManifest {
  version: 1;
  stamp: string;
  assets: string[];
}

/** `sw.js`, `precache.json` and `.well-known` never belong in the list. */
function isPrecachedPath(path: string): boolean {
  if (PRECACHED_ROOT_FILES.has(path)) return true;
  return PRECACHED_PREFIXES.some((prefix) => path.startsWith(prefix) && path.length > prefix.length);
}

export interface PrecacheChoice {
  /** The files to keep, sorted and without duplicates. */
  assets: string[];
  /** Files that would belong in the list and are too large for it. */
  tooLarge: BuiltFile[];
}

export function choosePrecachedFiles(files: readonly BuiltFile[]): PrecacheChoice {
  const candidates = files.filter(({ path }) => isPrecachedPath(path));
  const small = candidates.filter(({ bytes }) => bytes <= MAX_PRECACHED_BYTES);
  return {
    assets: [...new Set(small.map(({ path }) => path))].toSorted(),
    tooLarge: candidates.filter(({ bytes }) => bytes > MAX_PRECACHED_BYTES),
  };
}

/**
 * The worker source with the facts of this build written in.
 *
 * Throws when the placeholder is absent or appears more than once. A worker
 * without them would never differ between two builds, so no device would ever
 * install the next one, and nothing on the screen would say so.
 */
export function fillServiceWorker({ source, shell, doorDocument }: { source: string; shell: ShellFile; doorDocument: string }): string {
  const parts = source.split(BUILD_PLACEHOLDER);
  if (parts.length !== 2) {
    throw new Error(`sw.js must contain ${BUILD_PLACEHOLDER} exactly once, found ${parts.length - 1}.`);
  }
  const { stamp, sha256, appPaths } = shell;
  const packs = { path: PACKS_PATH, manifest: `${PACKS_PATH}manifest.json`, cache: PACKS_CACHE };
  const gates = { ...RULES_FOR_SERVICE_WORKER, policyHeader: POLICY_HEADER, doorDocument };
  return parts.join(JSON.stringify({ stamp, sha256, appPaths, packs, isolationHeader: ISOLATION_HEADER, gates }));
}
