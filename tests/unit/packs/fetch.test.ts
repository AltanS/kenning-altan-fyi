import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { gzipSync } from 'node:zlib';
import { z } from 'zod';

import { type PinnedPack } from '../../../scripts/packs/build';
import { fetchSources, lookUpUserAgent } from '../../../scripts/packs/fetch';
import { bytesOf } from './fake-server';

const sha256 = (data: Uint8Array): string => createHash('sha256').update(data).digest('hex');
const MODEL = bytesOf(300_000);
const VOCAB = bytesOf(5000, 3);

const pack = (...files: PinnedPack['files']): PinnedPack => ({
  id: 'mt-de-en',
  kind: 'mt',
  requires: [],
  resumable: false,
  licence: 'test',
  attribution: 'test',
  files,
});
describe('scripts/packs/fetch.ts', () => {
  let folder = '';
  let into = '';
  let base = '';
  /** Bytes per answer before the socket is closed. */
  let cutAfter = Number.POSITIVE_INFINITY;
  let status = 0;
  let seen: { url: string; range: string; agent: string }[] = [];
  const contents = new Map<string, Uint8Array>([
    ['/model', MODEL],
    ['/vocab.gz', gzipSync(VOCAB)],
  ]);

  const server = createServer((request, response) => {
    const url = request.url ?? '';
    const range = request.headers.range ?? '';
    seen.push({ url, range, agent: request.headers['user-agent'] ?? '' });
    if (url === '/versions') {
      response.writeHead(200).end(JSON.stringify({ versions: [{ version: '321.0.1.2' }] }));
      return;
    }
    const data = contents.get(url);
    if (status !== 0 || data === undefined) {
      response.writeHead(status || 404).end();
      return;
    }
    const from = Number(/^bytes=(\d+)-$/.exec(range)?.[1] ?? 0);
    const body = data.subarray(from);
    const headers = { 'content-length': String(body.length), 'content-range': `bytes ${from}-${data.length - 1}/${data.length}` };
    response.writeHead(range === '' ? 200 : 206, range === '' ? { 'content-length': body.length } : headers);
    if (body.length <= cutAfter) {
      response.end(body);
      return;
    }
    // A little later, so the client has read what was sent. An error throws away what is still queued.
    response.write(body.subarray(0, cutAfter), () => setTimeout(() => response.destroy(), 50));
  });

  const pin = (source: string, path: string, data: Uint8Array): PinnedPack['files'][number] => ({
    source,
    publish: source,
    gzip: false,
    bytes: data.length,
    sha256: sha256(data),
    origin: `${base}${path}`,
  });
  const run = (packs: PinnedPack[]) =>
    fetchSources({
      packs,
      into,
      nodeModules: join(folder, 'node_modules'),
      userAgent: () => lookUpUserAgent(`${base}/versions`),
      retryDelayMs: 1,
      report: () => {},
    });

  beforeEach(async () => {
    folder = await mkdtemp(join(tmpdir(), 'kenning-fetch-'));
    into = join(folder, 'into');
    await mkdir(into);
    cutAfter = Number.POSITIVE_INFINITY;
    status = 0;
    seen = [];
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
    const { port } = z.object({ port: z.number() }).parse(server.address());
    base = `http://127.0.0.1:${port}`;
  });
  afterEach(async () => {
    server.closeAllConnections();
    await new Promise((done) => server.close(done));
    await rm(folder, { recursive: true, force: true });
  });

  it('goes on after every cut and asks only for the missing bytes', async () => {
    cutAfter = 70_000;
    const report = await run([pack(pin('model.bin', '/model', MODEL))]);
    assert.deepEqual(report.missing, []);
    assert.equal(sha256(await readFile(join(into, 'model.bin'))), sha256(MODEL));
    const ranges = seen.filter((entry) => entry.url === '/model').map((entry) => entry.range);
    assert.equal(ranges[0], '');
    // At least four cuts. A busy machine may lose a chunk and ask once more, but never for bytes it already has.
    const offsets = ranges.slice(1).map((range) => Number(/^bytes=(\d+)-$/.exec(range)?.[1]));
    assert.ok(offsets.length >= 4);
    assert.ok(offsets.every((offset, index) => offset > 0 && offset >= (offsets[index - 1] ?? 0)));
    assert.equal(existsSync(join(into, 'model.bin.part')), false);
  });

  it('goes on from the part of an earlier run', async () => {
    await writeFile(join(into, 'model.bin.part'), MODEL.subarray(0, 1000));
    await run([pack(pin('model.bin', '/model', MODEL))]);
    assert.equal(seen.find((entry) => entry.url === '/model')?.range, 'bytes=1000-');
    assert.equal(sha256(await readFile(join(into, 'model.bin'))), sha256(MODEL));
  });

  it('unpacks a source that is offered gzipped', async () => {
    await run([pack(pin('vocab', '/vocab.gz', VOCAB))]);
    assert.equal(sha256(await readFile(join(into, 'vocab'))), sha256(VOCAB));
  });

  it('asks for nothing when the file is there', async () => {
    await writeFile(join(into, 'model.bin'), MODEL);
    const report = await run([pack(pin('model.bin', '/model', MODEL))]);
    assert.deepEqual(report.skipped, ['model.bin']);
    assert.equal(seen.length, 0);
  });

  it('keeps nothing of a file with the wrong hash and names it', async () => {
    const report = await run([pack({ ...pin('model.bin', '/model', MODEL), sha256: '0'.repeat(64) })]);
    assert.match(report.missing.join(), /model\.bin: what arrived is not the pinned file/);
    assert.equal(existsSync(join(into, 'model.bin')), false);
    assert.equal(existsSync(join(into, 'model.bin.part')), false);
  });

  it('names every source it cannot have and still fetches the rest', async () => {
    const npm = { ...pin('npm:engine.wasm', '/x', VOCAB), origin: 'npm:engine@1' };
    const report = await run([pack(pin('gone', '/gone', VOCAB), npm, pin('model.bin', '/model', MODEL))]);
    assert.deepEqual(report.fetched, ['model.bin']);
    assert.equal(report.missing.length, 2);
    assert.match(report.missing[0] ?? '', /gone: the server answered 404/);
    assert.match(report.missing[1] ?? '', /npm:engine\.wasm: not in node_modules/);
    assert.equal(seen.filter((entry) => entry.url === '/gone').length, 1);
  });

  it('gives up on a server that stays broken', async () => {
    status = 503;
    const report = await fetchSources({
      packs: [pack(pin('model.bin', '/model', MODEL))],
      into,
      nodeModules: folder,
      userAgent: () => Promise.resolve('test'),
      retryDelayMs: 1,
      report: () => {},
    });
    assert.equal(report.missing.length, 1);
    assert.equal(seen.length, 5);
  });

  it('sends a plain browser user agent with the version it looked up', async () => {
    await run([pack(pin('model.bin', '/model', MODEL))]);
    const agent = seen.find((entry) => entry.url === '/model')?.agent ?? '';
    assert.match(agent, /^Mozilla\/5\.0 \(Windows NT 10\.0; Win64; x64\).* Chrome\/321\.0\.0\.0 Safari\/537\.36$/);
  });
});
