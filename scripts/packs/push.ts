/**
 * Copies a built pack folder to a folder on another machine, over ssh.
 *
 *   pnpm exec tsx scripts/packs/push.ts --from <folder> --to <user@host>:<absolute path> [--go] [--delete] [--without <id,id>]
 *
 * Without --go it only looks and says what it would do. --delete also removes published files that neither the new
 * manifest nor the one before it names. --without leaves packs out of the manifest there, such as the language models
 * (6.8 GB): the app then offers no model on the device. --reserve-gb (default 5) is the free space that other apps on that machine keep.
 *
 * A file arrives under a ".part" name, is compared by sha256 there, and is renamed only then. manifest.json comes last,
 * so a reader never sees a manifest that names a file which is not there. A cut transfer goes on where it stopped.
 */
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join, posix, resolve } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

import { PACKS_PATH, type PackManifest } from '#app/lib/packs/manifest';
import { parseManifest } from '#app/lib/packs/manifest-schema';

import { checkFolder } from './build';

const MANIFEST = 'manifest.json';
const PREVIOUS = 'manifest.previous.json';
const SEND_TRIES = 3;
/** Only names with a content hash are ever deleted, so a wrong folder loses nothing else. */
const PUBLISHED_NAME = /\.[0-9a-f]{8}[./]/;
const SAFE_NAME = /^(?!\/)(?!.*(?:^|\/)\.{1,2}(?:\/|$))[A-Za-z0-9._/-]+$/;

export interface Remote {
  /** Runs one POSIX shell command on the other machine and returns what it printed. */
  run(command: string, input?: Readable): Promise<string>;
}

export function sshRemote(program: string, host: string): Remote {
  return {
    async run(command, input) {
      const child = spawn(program, [host, command], { stdio: ['pipe', 'pipe', 'pipe'] });
      const out: Buffer[] = [];
      const errors: Buffer[] = [];
      child.stdout.on('data', (data: Buffer) => out.push(data));
      child.stderr.on('data', (data: Buffer) => errors.push(data));
      const closed = new Promise<number | null>((done, failed) => {
        child.on('error', failed);
        child.on('close', done);
      });
      // A connection that drops breaks the pipe. The exit code below tells the story, so the pipe error adds nothing.
      const sent = pipeline(input ?? Readable.from([]), child.stdin).then(
        () => null,
        (error: Error) => error,
      );
      const [code, pipeError] = await Promise.all([closed, sent]);
      if (code !== 0) throw new Error(`ssh ended with ${code}: ${Buffer.concat(errors).toString().trim()}`);
      if (pipeError !== null) throw pipeError;
      return Buffer.concat(out).toString();
    },
  };
}

export interface PushOptions {
  from: string;
  remote: Remote;
  /** Absolute folder on the other machine. */
  dir: string;
  go: boolean;
  deleteOld: boolean;
  reserveBytes: number;
  /** Ids of packs that the target does not get. */
  without?: readonly string[];
  report: (line: string) => void;
}

export interface PushResult {
  /** Files that were sent, or that a dry run would send. manifest.json is last. */
  sent: string[];
  /** Files that were removed, or that a dry run would remove. */
  deleted: string[];
}

interface LocalFile {
  name: string;
  bytes: number;
  sha256: string;
}

const quote = (text: string): string => `'${text.replaceAll("'", `'\\''`)}'`;

const sha256 = (data: string): string => createHash('sha256').update(data).digest('hex');

function filesOf(manifest: PackManifest): LocalFile[] {
  const files = manifest.packs
    .flatMap((pack) => pack.files)
    .map(({ url, bytes, sha256: hash }) => ({ name: url.slice(PACKS_PATH.length), bytes, sha256: hash }));
  const unsafe = files.find((file) => !SAFE_NAME.test(file.name));
  if (unsafe !== undefined) throw new Error(`The manifest names a file that is not allowed: ${unsafe.name}`);
  return [...new Map(files.map((file) => [file.name, file])).values()];
}

/** The manifest without some packs. A wrong id, or a pack that another one needs, is an error and not a guess. */
function leaveOut(manifest: PackManifest, without: readonly string[]): PackManifest {
  const unknown = without.filter((id) => !manifest.packs.some((pack) => pack.id === id));
  if (unknown.length > 0) throw new Error(`There is no pack with this id: ${unknown.join(', ')}`);
  const packs = manifest.packs.filter((pack) => !without.includes(pack.id));
  const broken = packs.filter((pack) => pack.requires.some((id) => without.includes(id)));
  if (broken.length > 0) throw new Error(`These packs need one that is left out: ${broken.map((pack) => pack.id).join(', ')}`);
  return { ...manifest, packs };
}

function readRemoteManifest(text: string, name: string): PackManifest {
  const manifest = parseManifest(text);
  if (manifest === null) throw new Error(`${name} on the target is not a manifest. Look at it before you push`);
  return manifest;
}

/** Name and size of every file below the target folder. A folder that does not exist yet is empty. */
async function listRemote(remote: Remote, dir: string): Promise<Map<string, number>> {
  const out = await remote.run(
    `if [ -d ${quote(dir)} ]; then cd ${quote(dir)} && find . -type f | while IFS= read -r f; do ` +
      `printf '%s %s\\n' "$(wc -c < "$f")" "${'${f#./}'}"; done; fi`,
  );
  const lines = out.split('\n').filter(Boolean);
  return new Map(
    lines.map((line) => {
      const [, size, name] = /^\s*(\d+) (.+)$/.exec(line) ?? [];
      if (name === undefined) throw new Error(`Cannot read the file list of the target: ${line}`);
      return [name, Number(size)];
    }),
  );
}

async function freeBytes(remote: Remote, dir: string): Promise<number> {
  const out = await remote.run(
    `p=${quote(dir)}; while [ ! -d "$p" ]; do p=$(dirname "$p"); done; df -Pk "$p" | tail -n 1`,
  );
  const kilobytes = Number(out.trim().split(/\s+/)[3]);
  if (!Number.isFinite(kilobytes)) throw new Error(`Cannot read the free space of the target: ${out}`);
  return kilobytes * 1024;
}

async function remoteHash(remote: Remote, path: string): Promise<string> {
  return (await remote.run(`sha256sum < ${quote(path)}`)).split(' ')[0] ?? '';
}

async function remoteSize(remote: Remote, path: string): Promise<number> {
  return Number(await remote.run(`if [ -f ${quote(path)} ]; then wc -c < ${quote(path)}; else echo 0; fi`));
}

/** Sends one file to its ".part" name, going on from what is there, until the sha256 on the target is right. */
async function sendPart(options: PushOptions, file: LocalFile): Promise<void> {
  const { remote, dir } = options;
  const part = `${posix.join(dir, file.name)}.part`;
  let reason = 'the sha256 on the target differs';
  for (let attempt = 1; attempt <= SEND_TRIES; attempt += 1) {
    try {
      const there = await remoteSize(remote, part);
      const offset = there <= file.bytes ? there : 0;
      if (offset < file.bytes || there > file.bytes) {
        const redirect = offset > 0 ? '>>' : '>';
        await remote.run(`cat ${redirect} ${quote(part)}`, createReadStream(join(options.from, file.name), { start: offset }));
      }
      if ((await remoteHash(remote, part)) === file.sha256) return;
      reason = 'the sha256 on the target differs';
      await remote.run(`rm -f ${quote(part)}`);
    } catch (error) {
      reason = error instanceof Error ? error.message : String(error);
    }
    options.report(`${file.name}: try ${attempt} of ${SEND_TRIES} failed, ${reason}`);
  }
  throw new Error(`${file.name} did not arrive: ${reason}. Run again to go on`);
}

async function publish(remote: Remote, path: string): Promise<void> {
  await remote.run(`chmod 644 ${quote(`${path}.part`)} && mv -f ${quote(`${path}.part`)} ${quote(path)}`);
}

async function publishManifest(options: PushOptions, text: string, keepOld: boolean): Promise<void> {
  const { remote, dir } = options;
  const path = posix.join(dir, MANIFEST);
  await remote.run(`cat > ${quote(`${path}.part`)}`, Readable.from([text]));
  if ((await remoteHash(remote, `${path}.part`)) !== sha256(text))
    throw new Error('manifest.json did not arrive whole. The target still has the old one');
  if (keepOld) {
    const previous = posix.join(dir, PREVIOUS);
    await remote.run(`cp ${quote(path)} ${quote(`${previous}.part`)}`);
    await publish(remote, previous);
  }
  await publish(remote, path);
}

export async function pushPacks(options: PushOptions): Promise<PushResult> {
  const { remote, dir, report } = options;
  if (!posix.isAbsolute(dir) || posix.normalize(dir) === '/')
    throw new Error(`The target folder must be an absolute path and not the root: ${dir}`);

  const whole = await readFile(join(options.from, MANIFEST), 'utf8');
  const local = await checkFolder(options.from);
  if (local.problems.length > 0) throw new Error(`The folder is not good: ${local.problems.join(', ')}`);
  const { without = [] } = options;
  const manifest = leaveOut(readRemoteManifest(whole, MANIFEST), without);
  const text = without.length === 0 ? whole : JSON.stringify(manifest);
  const files = filesOf(manifest);

  const there = await listRemote(remote, dir);
  const remoteText = async (name: string) =>
    there.has(name) ? remote.run(`cat ${quote(posix.join(dir, name))}`) : null;
  const current = await remoteText(MANIFEST);
  const previous = await remoteText(PREVIOUS);

  const wanted: LocalFile[] = [];
  let needed = Buffer.byteLength(text);
  for (const file of files) {
    const same = there.get(file.name) === file.bytes;
    if (same && (await remoteHash(remote, posix.join(dir, file.name))) === file.sha256) continue;
    wanted.push(file);
    needed += file.bytes - Math.min(there.get(`${file.name}.part`) ?? 0, file.bytes);
  }

  const free = await freeBytes(remote, dir);
  report(`to send ${needed} bytes, free on the target ${free} bytes, kept for others ${options.reserveBytes} bytes`);
  if (free - needed < options.reserveBytes) throw new Error('Not enough free space on the target. Nothing was changed');

  const changes = current !== text;
  // The manifest that is "the one before" once this push is done.
  const before = changes ? current : previous;
  const listed = new Set(files.map((file) => file.name));
  if (before !== null) for (const file of filesOf(readRemoteManifest(before, 'The old manifest'))) listed.add(file.name);
  // A folder without any manifest was never a pack folder, so nothing in it is old.
  const isPackFolder = current !== null || previous !== null;
  const old =
    options.deleteOld && isPackFolder ?
      [...there.keys()].filter(
        (name) => PUBLISHED_NAME.test(name) && SAFE_NAME.test(name) && !listed.has(name.replace(/\.part$/, '')),
      )
    : [];

  const result: PushResult = { sent: [...wanted.map((file) => file.name), ...(changes ? [MANIFEST] : [])], deleted: old };
  if (!options.go) {
    for (const name of result.sent) report(`would send ${name}`);
    for (const name of old) report(`would delete ${name}`);
    report('dry run, nothing was changed. Add --go to do it');
    return result;
  }

  const folders = [dir, ...new Set(wanted.map((file) => posix.join(dir, posix.dirname(file.name))))];
  const made = [...new Set(folders)].map(quote).join(' ');
  await remote.run(`mkdir -p ${made} && chmod 755 ${made}`);
  // Every file is complete and renamed before the manifest that names it.
  for (const file of wanted) {
    await sendPart(options, file);
    await publish(remote, posix.join(dir, file.name));
    report(`sent ${file.name}`);
  }
  if (changes) {
    await publishManifest(options, text, current !== null);
    report(`sent ${MANIFEST}`);
  }
  if (old.length > 0) {
    await remote.run(`rm -f -- ${old.map((name) => quote(posix.join(dir, name))).join(' ')}`);
    const emptied = [...new Set(old.map((name) => posix.dirname(name)).filter((folder) => folder !== '.'))];
    for (const folder of emptied) await remote.run(`rmdir ${quote(posix.join(dir, folder))} 2>/dev/null || true`);
    for (const name of old) report(`deleted ${name}`);
  }
  return result;
}

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      from: { type: 'string' },
      to: { type: 'string' },
      go: { type: 'boolean', default: false },
      delete: { type: 'boolean', default: false },
      without: { type: 'string', default: '' },
      ssh: { type: 'string', default: 'ssh' },
      'reserve-gb': { type: 'string', default: '5' },
    },
  });
  const [, host, dir] = /^([A-Za-z0-9_][A-Za-z0-9_.@-]*):(\/.*)$/.exec(values.to ?? '') ?? [];
  if (values.from === undefined || host === undefined || dir === undefined)
    throw new Error('Use: --from <folder> --to <user@host>:<absolute path>');
  const reserve = Number(values['reserve-gb']);
  if (!Number.isFinite(reserve) || reserve < 0) throw new Error('--reserve-gb takes a number of gigabytes');

  await pushPacks({
    from: resolve(values.from),
    remote: sshRemote(values.ssh, host),
    dir,
    go: values.go,
    deleteOld: values.delete,
    reserveBytes: reserve * 1e9,
    without: values.without.split(',').filter(Boolean),
    report: (line) => console.log(`[packs] ${line}`),
  });
}

const entryPoint = process.argv.at(1);
if (entryPoint !== undefined && import.meta.url === pathToFileURL(resolve(entryPoint)).href) {
  await main();
}
