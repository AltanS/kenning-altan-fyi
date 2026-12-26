import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { chmod, mkdir, mkdtemp, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';

import type { PackManifest } from '#app/lib/packs/manifest';

import { pushPacks, sshRemote, type Remote } from '../../../scripts/packs/push';
import { bytesOf } from './fake-server';

const sha256 = (data: Uint8Array | string): string => createHash('sha256').update(data).digest('hex');

/**
 * Stands in for ssh: it ignores the host and runs the command in a local shell. With a file "cut" beside it, the next
 * upload stops after that many bytes, like a dropped connection.
 */
const FAKE_SSH = `#!/bin/sh
here=$(dirname "$0")
printf '%s\\n' "$2" >> "$here/log"
case "$2" in
  "cat >"*)
    if [ -f "$here/cut" ]; then
      bytes=$(cat "$here/cut"); rm "$here/cut"
      head -c "$bytes" | sh -c "$2"
      echo 'connection lost' >&2
      exit 255
    fi ;;
esac
exec sh -c "$2"
`;

describe('scripts/packs/push.ts', () => {
  let folder = '';
  let from = '';
  let dir = '';
  let remote: Remote;

  /** Writes a pack folder whose manifest names these files. */
  async function build(files: Record<string, Uint8Array>): Promise<void> {
    await rm(from, { recursive: true, force: true });
    await mkdir(join(from, 'lm.0123abcd'), { recursive: true });
    for (const [name, data] of Object.entries(files)) await writeFile(join(from, name), data);
    const manifest: PackManifest = {
      manifestVersion: 1,
      generatedAt: Object.keys(files).join(),
      packs: Object.entries(files).map(([name, data]) => ({
        id: name,
        kind: 'mt',
        version: '1',
        files: [{ url: `/packs/${name}`, bytes: data.length, sha256: sha256(data) }],
        requires: [],
        resumable: false,
        licence: 'test',
        attribution: 'test',
      })),
    };
    await writeFile(join(from, 'manifest.json'), JSON.stringify(manifest));
  }

  const push = (changes: { go?: boolean; deleteOld?: boolean; reserveBytes?: number; without?: string[] } = {}) =>
    pushPacks({ from, remote, dir, go: true, deleteOld: false, reserveBytes: 0, report: () => {}, ...changes });
  const there = async (): Promise<string[]> =>
    existsSync(dir) ? (await readdir(dir, { recursive: true })).toSorted() : [];
  const commands = async (): Promise<string[]> => (await readFile(join(folder, 'log'), 'utf8')).split('\n');

  const A = { 'a.11111111.model': bytesOf(100_000), 'lm.0123abcd/loader.js': bytesOf(100, 2) };
  const B = { 'b.22222222.model': bytesOf(200, 3) };
  const C = { 'c.33333333.model': bytesOf(300, 4) };

  beforeEach(async () => {
    folder = await mkdtemp(join(tmpdir(), 'kenning-push-'));
    from = join(folder, 'from');
    dir = join(folder, "target machine's", 'packs');
    const ssh = join(folder, 'ssh');
    await writeFile(ssh, FAKE_SSH);
    await chmod(ssh, 0o755);
    remote = sshRemote(ssh, 'nobody@nowhere');
    await build(A);
  });
  afterEach(() => rm(folder, { recursive: true, force: true }));

  it('changes nothing without go and says what it would send, the manifest last', async () => {
    const result = await push({ go: false });
    assert.deepEqual(result.sent, ['a.11111111.model', 'lm.0123abcd/loader.js', 'manifest.json']);
    assert.equal(existsSync(dir), false);
  });

  it('copies the folder, renames each file before the manifest, and makes it readable', async () => {
    await push();
    assert.equal(sha256(await readFile(join(dir, 'a.11111111.model'))), sha256(A['a.11111111.model']));
    assert.equal((await stat(join(dir, 'a.11111111.model'))).mode & 0o777, 0o644);
    assert.deepEqual(await there(), ['a.11111111.model', 'lm.0123abcd', 'lm.0123abcd/loader.js', 'manifest.json']);
    const moves = (await commands()).filter((line) => line.includes('mv -f'));
    assert.equal(moves.length, 3);
    assert.match(moves.at(-1) ?? '', /manifest\.json'$/);
    assert.deepEqual((await push()).sent, []);
  });

  it('leaves packs out of the folder and of the manifest there', async () => {
    const result = await push({ without: ['lm.0123abcd/loader.js'] });
    assert.deepEqual(result.sent, ['a.11111111.model', 'manifest.json']);
    const manifest = JSON.parse(await readFile(join(dir, 'manifest.json'), 'utf8'));
    assert.deepEqual(manifest.packs.map((pack: { id: string }) => pack.id), ['a.11111111.model']);
    assert.deepEqual((await push({ without: ['lm.0123abcd/loader.js'] })).sent, [], 'a second run sends nothing');
    await assert.rejects(push({ without: ['lm'] }), /no pack with this id: lm/);
  });

  it('leaves out no pack that another one needs', async () => {
    const path = join(from, 'manifest.json');
    const manifest = JSON.parse(await readFile(path, 'utf8'));
    manifest.packs[0].requires = ['lm.0123abcd/loader.js'];
    await writeFile(path, JSON.stringify(manifest));
    await assert.rejects(push({ without: ['lm.0123abcd/loader.js'] }), /need one that is left out: a\.11111111\.model/);
    assert.equal(existsSync(dir), false);
  });

  it('goes on where a cut transfer stopped', async () => {
    await writeFile(join(folder, 'cut'), '40000');
    await push();
    assert.equal(sha256(await readFile(join(dir, 'a.11111111.model'))), sha256(A['a.11111111.model']));
    assert.ok((await commands()).some((line) => line.startsWith("cat >> '")), 'the second try appends');
  });

  it('leaves no manifest behind when a file does not arrive', async () => {
    const real = remote;
    const lost: Remote = {
      run: (command, input) =>
        command.startsWith('sha256sum') && command.includes('loader.js') ? Promise.resolve('0  -') : real.run(command, input),
    };
    remote = lost;
    await assert.rejects(push(), /loader\.js did not arrive/);
    assert.equal(existsSync(join(dir, 'manifest.json')), false);
  });

  it('stops before the first byte when the space is short', async () => {
    await assert.rejects(push({ reserveBytes: Number.MAX_SAFE_INTEGER }), /Not enough free space/);
    assert.equal(existsSync(dir), false);
  });

  it('refuses a folder whose files do not match its manifest', async () => {
    await writeFile(join(from, 'a.11111111.model'), 'changed');
    await assert.rejects(push(), /The folder is not good/);
    assert.equal(existsSync(dir), false);
  });

  it('deletes only with the flag, and only what neither of the last two manifests names', async () => {
    await push();
    await writeFile(join(dir, 'notes.txt'), 'someone else');
    await build(B);
    await push();
    await build(C);
    await push();
    assert.ok(existsSync(join(dir, 'a.11111111.model')), 'no flag, nothing deleted');

    const planned = await push({ go: false, deleteOld: true });
    assert.deepEqual(planned.deleted.toSorted(), ['a.11111111.model', 'lm.0123abcd/loader.js']);
    assert.ok(existsSync(join(dir, 'a.11111111.model')));

    await push({ deleteOld: true });
    assert.deepEqual(await there(), [
      'b.22222222.model',
      'c.33333333.model',
      'manifest.json',
      'manifest.previous.json',
      'notes.txt',
    ]);
  });

  it('deletes nothing in a folder that never had a manifest', async () => {
    await mkdir(dir, { recursive: true });
    await writeFile(join(dir, 'other.99999999.db'), 'another app');
    assert.deepEqual((await push({ deleteOld: true })).deleted, []);
    assert.ok(existsSync(join(dir, 'other.99999999.db')));
  });
});
