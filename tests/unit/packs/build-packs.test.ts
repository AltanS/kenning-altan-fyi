import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { appendFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { gunzipSync } from 'node:zlib';

import { fileNameOf } from '#app/lib/packs/read';
import pins from '../../../scripts/packs/pins.json';
import { buildPacks, checkFolder, CHUNK_BYTES, pinsSchema, type PinnedPack } from '../../../scripts/packs/build';

const sha256 = (data: Uint8Array): string => createHash('sha256').update(data).digest('hex');

function pinned(source: string, publish: string, data: Uint8Array, gzip = false): PinnedPack['files'][number] {
  return { source, publish, gzip, bytes: data.length, sha256: sha256(data), origin: 'test' };
}

const WASM = Buffer.from('a small engine');
const LOADER = Buffer.from('a loader');
const VOCAB = Buffer.from('a vocabulary '.repeat(200));
/** Two full chunks and a rest, with bytes that differ from chunk to chunk. */
const MODEL = Buffer.concat([Buffer.alloc(CHUNK_BYTES, 1), Buffer.alloc(CHUNK_BYTES, 2), Buffer.from('rest')]);

const ENGINE: PinnedPack = {
  id: 'engine-litert',
  kind: 'engine',
  runtime: 'litert',
  requires: [],
  resumable: false,
  licence: 'Apache-2.0',
  attribution: 'test',
  files: [pinned('loader.js', 'lm.{pack}/loader.js', LOADER), pinned('engine.wasm', 'lm.{pack}/engine.wasm', WASM)],
};
const LM: PinnedPack = {
  ...ENGINE,
  id: 'lm-test',
  kind: 'lm',
  requires: ['engine-litert'],
  resumable: true,
  files: [pinned('model.bin', 'model.{hash}.bin', MODEL)],
};
const MT: PinnedPack = {
  ...ENGINE,
  id: 'mt-de-en',
  kind: 'mt',
  runtime: undefined,
  pair: { from: 'de', to: 'en' },
  files: [pinned('de-en.vocab', 'de-en.{hash}.vocab.gz', VOCAB, true)],
};

describe('scripts/packs/build.ts', () => {
  let folder = '';
  let from = '';
  let out = '';

  const build = (packs: PinnedPack[], partial = false) =>
    buildPacks({ packs, from: [from], out, partial, report: () => {} });

  beforeEach(async () => {
    folder = await mkdtemp(join(tmpdir(), 'kenning-packs-'));
    from = join(folder, 'from');
    out = join(folder, 'out');
    await mkdir(from);
    await writeFile(join(from, 'loader.js'), LOADER);
    await writeFile(join(from, 'engine.wasm'), WASM);
    await writeFile(join(from, 'model.bin'), MODEL);
    await writeFile(join(from, 'de-en.vocab'), VOCAB);
  });
  afterEach(() => rm(folder, { recursive: true, force: true }));

  it('gives a big file one hash per chunk, and the hashes are those of the slices', async () => {
    const manifest = await build([ENGINE, LM]);
    const file = manifest.packs.find((pack) => pack.id === 'lm-test')?.files[0];
    assert.equal(file?.chunk, CHUNK_BYTES);
    assert.deepEqual(file?.chunkSha256, [
      sha256(MODEL.subarray(0, CHUNK_BYTES)),
      sha256(MODEL.subarray(CHUNK_BYTES, 2 * CHUNK_BYTES)),
      sha256(MODEL.subarray(2 * CHUNK_BYTES)),
    ]);
    assert.equal(file?.sha256, sha256(MODEL));
  });

  it('names a file after the bytes that are served, not after the source', async () => {
    const manifest = await build([MT]);
    const file = manifest.packs[0]?.files[0];
    assert.ok(file);
    const served = await readFile(join(out, fileNameOf(file.url)));
    assert.equal(file.url, `/packs/de-en.${sha256(served).slice(0, 8)}.vocab.gz`);
    assert.equal(file.bytes, served.length);
    assert.deepEqual(gunzipSync(served), VOCAB);
  });

  it('puts files that load each other into one folder, named after the version', async () => {
    const manifest = await build([ENGINE]);
    const [engine] = manifest.packs;
    assert.deepEqual(
      engine?.files.map((file) => file.url),
      [`/packs/lm.${engine?.version}/loader.js`, `/packs/lm.${engine?.version}/engine.wasm`],
    );
  });

  it('refuses a source file with other bytes, and the old manifest stays', async () => {
    await build([ENGINE, MT]);
    const before = await readFile(join(out, 'manifest.json'), 'utf8');
    await appendFile(join(from, 'engine.wasm'), '!');
    await assert.rejects(build([MT, ENGINE]), /engine\.wasm is not the pinned file/);
    assert.equal(await readFile(join(out, 'manifest.json'), 'utf8'), before);
  });

  it('refuses a pack that needs one that is not there', async () => {
    await assert.rejects(build([LM]), /needs engine-litert/);
    assert.equal(existsSync(join(out, 'manifest.json')), false);
  });

  it('keeps the packs of the content build, and drops an engine pack that is no longer pinned', async () => {
    const manifest = await build([ENGINE, MT]);
    const course = { ...manifest.packs[0], id: 'course-de', kind: 'course' };
    await writeFile(join(out, 'manifest.json'), JSON.stringify({ ...manifest, packs: [...manifest.packs, course] }));

    const ids = async (packs: PinnedPack[], partial: boolean) =>
      (await build(packs, partial)).packs.map(({ id }) => id);
    assert.deepEqual(await ids([MT], true), ['course-de', 'engine-litert', 'mt-de-en']);
    assert.deepEqual(await ids([MT], false), ['course-de', 'mt-de-en']);
  });

  it('checks a folder: good, then a changed file, a missing file and a file nobody uses', async () => {
    const manifest = await build([ENGINE, LM]);
    const good = await checkFolder(out);
    assert.deepEqual([good.problems, good.unused, good.files], [[], [], 3]);

    const url = (id: string) =>
      manifest.packs.find((pack) => pack.id === id)?.files[0]?.url.slice('/packs/'.length) ?? '';
    await appendFile(join(out, url('lm-test')), '!');
    await rm(join(out, url('engine-litert')));
    await writeFile(join(out, 'old.bin'), 'old');
    const bad = await checkFolder(out);
    assert.deepEqual(bad.unused, ['old.bin']);
    assert.ok(bad.problems.some((line) => line === `${url('engine-litert')} is missing`));
    assert.ok(bad.problems.some((line) => line === `${url('lm-test')} has another content`));
  });

  it('has pins that parse, with a licence and an origin for every file', () => {
    const { packs } = pinsSchema.parse(pins);
    assert.equal(new Set(packs.map((pack) => pack.id)).size, packs.length);
    for (const file of packs.flatMap((pack) => pack.files)) assert.match(file.origin, /^(https:\/\/|npm:)/);
  });
});
