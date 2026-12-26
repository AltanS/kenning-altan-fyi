/**
 * Builds the folder that the server offers under /packs, and its manifest.json.
 *
 *   pnpm exec tsx scripts/packs/build.ts --out <folder> --from <folder> [--from <folder>] [--only <pack id>]
 *   pnpm exec tsx scripts/packs/build.ts --check <folder>
 *
 * It downloads nothing. The source files must already be in one of the --from folders, or in node_modules. Each one is
 * compared with scripts/packs/pins.json first, so a wrong or changed file never gets into a pack.
 *
 * The output holds more than 7 GB. It never belongs in git, so a folder inside this repository is refused.
 *
 * A published file never changes, because its name holds its hash. manifest.json is written last and in one step. So an
 * app that reads the folder during a build sees the old packs or the new ones, never a half built set. Older files stay
 * on the disk, because an open tab may still load them. The script lists them, a person removes them.
 */
import { createHash } from 'node:crypto';
import { constants, createReadStream, createWriteStream, existsSync } from 'node:fs';
import { copyFile, mkdir, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import { basename, dirname, join, relative, resolve, sep } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { createGzip } from 'node:zlib';
import { z } from 'zod';

import { LANGS } from '#app/lib/lang';
import { PACKS_PATH, type PackEntry, type PackFile, type PackKind, type PackManifest } from '#app/lib/packs/manifest';
import { parseManifest } from '#app/lib/packs/manifest-schema';

const REPO_ROOT = resolve(import.meta.dirname, '..', '..');

/** One chunk of a resumed download. Small enough to lose, large enough to keep the hash list short. */
export const CHUNK_BYTES = 16 * 1024 * 1024;

/** Characters of a sha256 in a file name. The full hash is in the manifest. */
const NAME_HASH_LENGTH = 8;

/** The kinds this script builds. Entries of the other kinds in an existing manifest belong to the content build and stay. */
const OWN_KINDS: ReadonlySet<PackKind> = new Set(['engine', 'mt', 'lm']);

const pinnedFileSchema = z.object({
  /** A file name in a --from folder, or "npm:" and a path in node_modules. */
  source: z.string(),
  /** {hash}: start of the sha256 of the published file. {pack}: start of the pack version, for files that must share a folder. */
  publish: z.string(),
  gzip: z.boolean().default(false),
  bytes: z.number().int().positive(),
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
  origin: z.string(),
});

const pinnedPackSchema = z.object({
  id: z.string(),
  kind: z.enum(['engine', 'mt', 'lm']),
  pair: z.object({ from: z.enum(LANGS), to: z.enum(LANGS) }).optional(),
  runtime: z.enum(['litert', 'wllama']).optional(),
  requires: z.array(z.string()),
  resumable: z.boolean(),
  licence: z.string().min(1),
  attribution: z.string().min(1),
  files: z.array(pinnedFileSchema).min(1),
});

export const pinsSchema = z.object({ comment: z.string(), packs: z.array(pinnedPackSchema) });
export type PinnedPack = z.infer<typeof pinnedPackSchema>;
type PinnedFile = z.infer<typeof pinnedFileSchema>;

export interface BuildOptions {
  packs: readonly PinnedPack[];
  /** Folders that hold the source files. */
  from: readonly string[];
  out: string;
  /** true with --only: the engine and model packs that are not built now stay in the manifest. */
  partial: boolean;
  /** Said once per pack, for a person who waits. */
  report: (line: string) => void;
}

interface Hashed {
  bytes: number;
  sha256: string;
  chunks: string[];
}

/** Hashes a file once, as a whole and per chunk. */
async function hashFile(path: string): Promise<Hashed> {
  const whole = createHash('sha256');
  const chunks: string[] = [];
  let chunk = createHash('sha256');
  let inChunk = 0;
  let bytes = 0;

  for await (const data of createReadStream(path, { highWaterMark: 1024 * 1024 })) {
    const part = z.instanceof(Buffer).parse(data);
    whole.update(part);
    bytes += part.length;
    let at = 0;
    while (at < part.length) {
      const piece = part.subarray(at, at + CHUNK_BYTES - inChunk);
      chunk.update(piece);
      inChunk += piece.length;
      at += piece.length;
      if (inChunk === CHUNK_BYTES) {
        chunks.push(chunk.digest('hex'));
        chunk = createHash('sha256');
        inChunk = 0;
      }
    }
  }
  if (inChunk > 0) chunks.push(chunk.digest('hex'));
  return { bytes, sha256: whole.digest('hex'), chunks };
}

/** Where the source file is on this machine. */
function findSource(file: PinnedFile, from: readonly string[]): string {
  const candidates =
    file.source.startsWith('npm:') ?
      [join(REPO_ROOT, 'node_modules', file.source.slice('npm:'.length))]
    : from.map((folder) => join(folder, file.source));
  const found = candidates.find((path) => existsSync(path));
  if (found === undefined)
    throw new Error(`${file.source} is in none of: ${candidates.join(', ')}. It comes from ${file.origin}`);
  return found;
}

/** Copies or packs one source file next to its final place. The name is not known before the hash is. */
async function stage(file: PinnedFile, options: BuildOptions): Promise<{ path: string; hashed: Hashed }> {
  const source = findSource(file, options.from);
  const original = await hashFile(source);
  if (original.bytes !== file.bytes || original.sha256 !== file.sha256) {
    throw new Error(`${source} is not the pinned file: ${original.bytes} bytes, sha256 ${original.sha256}`);
  }

  const path = join(options.out, `.building-${basename(file.source)}`);
  if (file.gzip) {
    await pipeline(createReadStream(source), createGzip({ level: 9 }), createWriteStream(path));
    return { path, hashed: await hashFile(path) };
  }
  // A copy on write clone where the file system has it: a second copy of a 4 GB file costs nothing.
  await copyFile(source, path, constants.COPYFILE_FICLONE);
  return { path, hashed: original };
}

/** The version of a pack: it changes when any of its files changes. */
function versionOf(hashes: readonly string[]): string {
  const [first, ...others] = hashes;
  if (first === undefined) throw new Error('A pack needs a file');
  if (others.length === 0) return first.slice(0, NAME_HASH_LENGTH);
  return createHash('sha256').update(hashes.join('\n')).digest('hex').slice(0, NAME_HASH_LENGTH);
}

async function buildPack(pack: PinnedPack, options: BuildOptions): Promise<PackEntry> {
  const staged: { path: string; hashed: Hashed; publish: string }[] = [];
  for (const file of pack.files) staged.push({ ...(await stage(file, options)), publish: file.publish });
  const version = versionOf(staged.map((file) => file.hashed.sha256));

  const files: PackFile[] = [];
  for (const { path, hashed, publish } of staged) {
    const name = publish.replace('{hash}', hashed.sha256.slice(0, NAME_HASH_LENGTH)).replace('{pack}', version);
    const target = join(options.out, name);
    await mkdir(dirname(target), { recursive: true });
    await rename(path, target);
    const file: PackFile = { url: `${PACKS_PATH}${name}`, bytes: hashed.bytes, sha256: hashed.sha256 };
    files.push(pack.resumable ? { ...file, chunk: CHUNK_BYTES, chunkSha256: hashed.chunks } : file);
  }

  const { id, kind, pair, runtime, requires, resumable, licence, attribution } = pack;
  const entry: PackEntry = { id, kind, version, files, requires, resumable, licence, attribution };
  if (pair !== undefined) entry.pair = pair;
  if (runtime !== undefined) entry.runtime = runtime;
  options.report(`${id} ${version}, ${files.length} files, ${files.reduce((sum, file) => sum + file.bytes, 0)} bytes`);
  return entry;
}

async function readManifest(out: string): Promise<PackManifest | null> {
  const path = join(out, 'manifest.json');
  if (!existsSync(path)) return null;
  const manifest = parseManifest(await readFile(path, 'utf8'));
  // Going on would write a new manifest without the content packs that the old one names.
  if (manifest === null) throw new Error(`${path} is not a manifest. Look at it before you build again`);
  return manifest;
}

/** Builds the given packs into `out`. A full build drops engine and model packs that are no longer pinned. */
export async function buildPacks(options: BuildOptions): Promise<PackManifest> {
  await mkdir(options.out, { recursive: true });
  const built: PackEntry[] = [];
  for (const pack of options.packs) built.push(await buildPack(pack, options));

  const before = await readManifest(options.out);
  const builtIds = new Set(built.map((entry) => entry.id));
  const kept = (before?.packs ?? []).filter(
    (entry) => !builtIds.has(entry.id) && (options.partial || !OWN_KINDS.has(entry.kind)),
  );
  const manifest: PackManifest = {
    manifestVersion: 1,
    generatedAt: new Date().toISOString(),
    packs: [...built, ...kept].toSorted((left, right) => left.id.localeCompare(right.id)),
  };

  const known = new Set(manifest.packs.map((entry) => entry.id));
  const orphan = manifest.packs.flatMap((entry) => entry.requires).find((id) => !known.has(id));
  if (orphan !== undefined) throw new Error(`A pack needs ${orphan}, which is not in the manifest`);

  const temporary = join(options.out, '.building-manifest.json');
  await writeFile(temporary, `${JSON.stringify(manifest, null, 1)}\n`, 'utf8');
  await rename(temporary, join(options.out, 'manifest.json'));
  return manifest;
}

export interface FolderReport {
  /** One line per file that is missing or different. Empty means the folder is good. */
  problems: string[];
  /** Files that no pack of the manifest uses. */
  unused: string[];
  files: number;
  bytes: number;
}

/** Reads every file of the manifest again and compares size, sha256 and chunk hashes. */
export async function checkFolder(out: string): Promise<FolderReport> {
  const manifest = await readManifest(out);
  if (manifest === null) throw new Error(`${out} has no manifest.json`);
  const report: FolderReport = { problems: [], unused: [], files: 0, bytes: 0 };
  const used = new Set(['manifest.json']);

  for (const file of manifest.packs.flatMap((entry) => entry.files)) {
    const name = file.url.slice(PACKS_PATH.length);
    used.add(name);
    const path = join(out, name);
    if (!existsSync(path)) {
      report.problems.push(`${name} is missing`);
      continue;
    }
    const found = await hashFile(path);
    report.files += 1;
    report.bytes += found.bytes;
    if (found.bytes !== file.bytes || found.sha256 !== file.sha256) report.problems.push(`${name} has another content`);
    if (file.chunkSha256 !== undefined && file.chunkSha256.join() !== found.chunks.join())
      report.problems.push(`${name} has other chunk hashes`);
  }

  for (const name of await readdir(out, { recursive: true })) {
    if ((await stat(join(out, name))).isFile() && !used.has(name.split(sep).join('/'))) report.unused.push(name);
  }
  return report;
}

function isInside(folder: string, parent: string): boolean {
  const path = relative(parent, folder);
  return path === '' || (!path.startsWith('..') && !path.startsWith(sep));
}

async function printCheck(out: string): Promise<void> {
  const report = await checkFolder(out);
  for (const line of report.problems) console.error(`[packs] ${line}`);
  for (const name of report.unused)
    console.log(`[packs] not in the manifest, remove it when no old app needs it: ${name}`);
  if (report.problems.length > 0) throw new Error(`${report.problems.length} files are wrong in ${out}`);
  console.log(`[packs] ${report.files} files are good, ${report.bytes} bytes`);
}

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      out: { type: 'string' },
      from: { type: 'string', multiple: true, default: [] },
      only: { type: 'string', multiple: true, default: [] },
      check: { type: 'string' },
    },
  });
  if (values.check !== undefined) return printCheck(resolve(values.check));
  if (values.out === undefined) throw new Error('Say where the packs go: --out <folder>');

  const out = resolve(values.out);
  if (isInside(out, REPO_ROOT))
    throw new Error(`${out} is inside the repository. Packs never go into git, choose another folder`);

  const pins = pinsSchema.parse(JSON.parse(await readFile(join(import.meta.dirname, 'pins.json'), 'utf8')));
  const unknown = values.only.find((id) => !pins.packs.some((pack) => pack.id === id));
  if (unknown !== undefined) throw new Error(`pins.json has no pack ${unknown}`);
  const packs = pins.packs.filter((pack) => values.only.length === 0 || values.only.includes(pack.id));

  try {
    await buildPacks({
      packs,
      from: values.from.map((folder) => resolve(folder)),
      out,
      partial: values.only.length > 0,
      report: (line) => console.log(`[packs] ${line}`),
    });
  } finally {
    for (const name of existsSync(out) ? await readdir(out) : []) {
      if (name.startsWith('.building-')) await rm(join(out, name));
    }
  }
  await printCheck(out);
}

const entryPoint = process.argv.at(1);
if (entryPoint !== undefined && import.meta.url === pathToFileURL(resolve(entryPoint)).href) {
  await main();
}
