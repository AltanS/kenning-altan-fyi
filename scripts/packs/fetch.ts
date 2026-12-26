/**
 * Fills the folder that build.ts reads, with the source files named in scripts/packs/pins.json.
 *
 *   pnpm exec tsx scripts/packs/fetch.ts --into <folder> [--only <pack id>]
 *
 * A file that is already there with the pinned size and sha256 is left alone. A cut download goes on where it stopped,
 * also in a later run, from a file that ends in ".part". Files that come from npm are only checked in node_modules.
 * Whatever cannot be had is named at the end, and the run fails.
 *
 * The request says nothing about who asks: it carries the user agent of an ordinary Chrome on Windows, with the major
 * version that is stable today.
 */
import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream, existsSync } from 'node:fs';
import { mkdir, open, readFile, rename, rm, stat } from 'node:fs/promises';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { setTimeout as sleep } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { createGunzip } from 'node:zlib';
import { z } from 'zod';

import { pinsSchema, type PinnedPack } from './build';

const REPO_ROOT = resolve(import.meta.dirname, '..', '..');

export const VERSION_URL = 'https://versionhistory.googleapis.com/v1/chrome/platforms/win/channels/stable/versions';

/** Tries in a row that bring no new byte before a file is given up. */
const MAX_TRIES_WITHOUT_PROGRESS = 5;
/** A bound for all tries of one file, also for a line that drops after every few megabytes. */
const MAX_TRIES = 1000;
/** A connection that sends nothing for this long counts as cut. */
const IDLE_MS = 60_000;

type PinnedFile = PinnedPack['files'][number];

export interface FetchOptions {
  packs: readonly PinnedPack[];
  into: string;
  nodeModules: string;
  /** Asked once, and only when something has to be downloaded. */
  userAgent: () => Promise<string>;
  retryDelayMs: number;
  report: (line: string) => void;
}

export interface FetchReport {
  fetched: string[];
  skipped: string[];
  /** One line per source that could not be had, with the reason and where it comes from. */
  missing: string[];
}

/** An answer that another try will not change. */
class Refused extends Error {}

const versionsSchema = z.object({ versions: z.array(z.object({ version: z.string().regex(/^\d+\./) })).min(1) });

export async function lookUpUserAgent(url: string): Promise<string> {
  const response = await fetch(url, { signal: AbortSignal.timeout(IDLE_MS) });
  if (!response.ok) throw new Error(`${url} answered ${response.status}, so the browser version is not known`);
  const newest = versionsSchema.parse(await response.json()).versions[0];
  const [major] = (newest?.version ?? '').split('.');
  return `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${major}.0.0.0 Safari/537.36`;
}

async function sizeOf(path: string): Promise<number> {
  if (!existsSync(path)) return 0;
  return (await stat(path)).size;
}

async function isPinned(path: string, file: PinnedFile): Promise<boolean> {
  if ((await sizeOf(path)) !== file.bytes) return false;
  const hash = createHash('sha256');
  await pipeline(createReadStream(path), hash);
  return hash.digest('hex') === file.sha256;
}

/** The full size of the file at the server, when it says. */
function announcedBytes(response: Response, offset: number): number | null {
  const range = /\/(\d+)$/.exec(response.headers.get('content-range') ?? '');
  if (range !== null) return Number(range[1]);
  const length = response.headers.get('content-length');
  return length === null ? null : offset + Number(length);
}

/** One request. Appends to `part` and says how large the whole file is, if the server told. */
async function requestOnce(url: string, part: string, userAgent: string): Promise<number | null> {
  const have = await sizeOf(part);
  const idle = new AbortController();
  const timer = setTimeout(() => idle.abort(new Error('no data for too long')), IDLE_MS);
  try {
    const headers = new Headers({ 'user-agent': userAgent, 'accept-encoding': 'identity' });
    if (have > 0) headers.set('range', `bytes=${have}-`);
    const response = await fetch(url, { headers, signal: idle.signal });
    // Nothing is left to ask for: the part is already complete. The hash decides whether it is good.
    if (response.status === 416) return have;
    const temporary = response.status >= 500 || response.status === 408 || response.status === 429;
    if (temporary) throw new Error(`the server answered ${response.status}`);
    if (!response.ok || response.body === null) throw new Refused(`the server answered ${response.status}`);
    // A packed answer would make offsets and hashes mean something else.
    const encoding = response.headers.get('content-encoding') ?? 'identity';
    if (encoding !== 'identity') throw new Refused(`the server packed the answer (${encoding})`);

    const resumes = response.status === 206;
    if (resumes && !(response.headers.get('content-range') ?? '').startsWith(`bytes ${have}-`))
      throw new Refused('the server answered with another range than asked');
    const total = announcedBytes(response, resumes ? have : 0);

    const target = await open(part, resumes ? 'a' : 'w');
    try {
      const reader = response.body.getReader();
      for (let next = await reader.read(); !next.done; next = await reader.read()) {
        timer.refresh();
        await target.write(next.value);
      }
    } finally {
      await target.close();
    }
    return total;
  } finally {
    clearTimeout(timer);
  }
}

/** Downloads `url` into `part` until it is complete, going on after every cut. */
async function downloadWhole(url: string, part: string, userAgent: string, options: FetchOptions): Promise<void> {
  let idleTries = 0;
  let reason = '';
  for (let attempt = 1; attempt <= MAX_TRIES && idleTries < MAX_TRIES_WITHOUT_PROGRESS; attempt += 1) {
    const before = await sizeOf(part);
    try {
      const total = await requestOnce(url, part, userAgent);
      const size = await sizeOf(part);
      if (total === null || size >= total) return;
      reason = `the answer ended at ${size} of ${total} bytes`;
    } catch (error) {
      if (error instanceof Refused) throw error;
      reason = error instanceof Error ? error.message : String(error);
    }
    idleTries = (await sizeOf(part)) > before ? 0 : idleTries + 1;
    options.report(`cut at ${await sizeOf(part)} bytes (${reason}), going on`);
    await sleep(options.retryDelayMs * Math.max(1, idleTries));
  }
  throw new Error(`the download keeps failing: ${reason}. What arrived stays in ${part}`);
}

/** Some sources are offered gzipped, while the pin describes the unpacked file. */
async function isGzip(path: string): Promise<boolean> {
  const handle = await open(path, 'r');
  try {
    const { buffer } = await handle.read(Buffer.alloc(2), 0, 2, 0);
    return buffer[0] === 0x1f && buffer[1] === 0x8b;
  } finally {
    await handle.close();
  }
}

async function downloadFile(file: PinnedFile, target: string, userAgent: string, options: FetchOptions): Promise<void> {
  const part = `${target}.part`;
  await mkdir(dirname(target), { recursive: true });
  await downloadWhole(file.origin, part, userAgent, options);

  const unpacked = `${target}.unpacked`;
  const packed = await isGzip(part);
  try {
    if (packed) await pipeline(createReadStream(part), createGunzip(), createWriteStream(unpacked));
    const candidate = packed ? unpacked : part;
    if (!(await isPinned(candidate, file)))
      throw new Error(`what arrived is not the pinned file (${await sizeOf(candidate)} bytes, ${file.bytes} expected)`);
    await rename(candidate, target);
  } finally {
    // Complete but wrong or already used: going on from it would never help.
    await rm(part, { force: true });
    await rm(unpacked, { force: true });
  }
}

export async function fetchSources(options: FetchOptions): Promise<FetchReport> {
  const report: FetchReport = { fetched: [], skipped: [], missing: [] };
  const files = new Map(options.packs.flatMap((pack) => pack.files).map((file) => [file.source, file]));
  let userAgent: string | undefined;

  for (const file of files.values()) {
    const fromNpm = file.source.startsWith('npm:');
    const path =
      fromNpm ? join(options.nodeModules, file.source.slice('npm:'.length)) : join(options.into, file.source);
    if (await isPinned(path, file)) {
      report.skipped.push(file.source);
      continue;
    }
    if (fromNpm) {
      report.missing.push(`${file.source}: not in node_modules as pinned, run pnpm install (${file.origin})`);
      continue;
    }
    if (!/^https?:\/\//.test(file.origin)) {
      report.missing.push(`${file.source}: pins.json names no address to get it from (${file.origin})`);
      continue;
    }
    userAgent ??= await options.userAgent();
    options.report(`${file.source}: ${file.bytes} bytes`);
    try {
      await downloadFile(file, path, userAgent, options);
      report.fetched.push(file.source);
    } catch (error) {
      // The other files can still be had. All failures are named together at the end.
      const reason = error instanceof Error ? error.message : String(error);
      report.missing.push(`${file.source}: ${reason} (${file.origin})`);
    }
  }
  return report;
}

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: { into: { type: 'string' }, only: { type: 'string', multiple: true, default: [] } },
  });
  if (values.into === undefined) throw new Error('Say where the source files go: --into <folder>');

  const into = resolve(values.into);
  const inRepository = !relative(REPO_ROOT, into).startsWith(`..${sep}`) && relative(REPO_ROOT, into) !== '..';
  if (inRepository) throw new Error(`${into} is inside the repository. Model files never go into git`);

  const pins = pinsSchema.parse(JSON.parse(await readFile(join(import.meta.dirname, 'pins.json'), 'utf8')));
  const unknown = values.only.find((id) => !pins.packs.some((pack) => pack.id === id));
  if (unknown !== undefined) throw new Error(`pins.json has no pack ${unknown}`);

  const report = await fetchSources({
    packs: pins.packs.filter((pack) => values.only.length === 0 || values.only.includes(pack.id)),
    into,
    nodeModules: join(REPO_ROOT, 'node_modules'),
    userAgent: () => lookUpUserAgent(VERSION_URL),
    retryDelayMs: 2000,
    report: (line) => console.log(`[packs] ${line}`),
  });
  console.log(`[packs] ${report.fetched.length} fetched, ${report.skipped.length} already there`);
  for (const line of report.missing) console.error(`[packs] missing ${line}`);
  if (report.missing.length > 0) throw new Error(`${report.missing.length} source files are missing`);
}

const entryPoint = process.argv.at(1);
if (entryPoint !== undefined && import.meta.url === pathToFileURL(resolve(entryPoint)).href) {
  await main();
}
