import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { PackError, type DevicePacks } from '#app/lib/packs/client';
import type { PackEntry } from '#app/lib/packs/manifest';

import { createDevice, entry } from './fake-device';
import { bytesOf, startServer, type FakeServer } from './fake-server';

const WASM = '/packs/engine.aaaa.wasm';
const MODEL = '/packs/de-en.bbbb.model.gz';
const VOCAB = '/packs/de-en.cccc.vocab.gz';

let server: FakeServer;
let device: ReturnType<typeof createDevice>;
let engine: PackEntry;
let german: PackEntry;
let turkish: PackEntry;

beforeEach(async () => {
  server = await startServer();
  engine = entry('engine', [server.file(WASM, bytesOf(700, 1))], { kind: 'engine' });
  const vocab = server.file(VOCAB, bytesOf(200, 3));
  german = entry('mt-de-en', [server.file(MODEL, bytesOf(900, 2)), vocab], { requires: ['engine'] });
  turkish = entry('mt-tr-en', [server.file('/packs/tr-en.dddd.model.gz', bytesOf(300, 4))], { requires: ['engine'] });
  server.publish([german, turkish, engine]);
  device = createDevice(server);
});
afterEach(() => server.close());

describe('a small pack', () => {
  it('downloads what it requires first and reports one total', async () => {
    const seen: [number, number][] = [];
    await device.packs.download('mt-de-en', { onProgress: (received, total) => seen.push([received, total]) });

    assert.deepEqual(device.jobs, ['engine', 'mt-de-en']);
    assert.ok(seen.every(([, total]) => total === 1800));
    assert.deepEqual(seen.at(-1), [1800, 1800]);
    assert.ok(seen.every(([received], i) => i === 0 || received >= (seen[i - 1]?.[0] ?? 0)));
    assert.equal(device.cache.get(WASM)?.status, 200);
    assert.equal(device.cache.get(WASM)?.headers.get('content-type'), 'application/wasm');
    assert.equal(device.cache.get(MODEL)?.headers.get('content-type'), 'application/gzip');
    assert.equal(server.ranges(WASM)[0], 'bytes=0-');
  });

  it('starts a cut file again from zero and refuses wrong bytes', async () => {
    server.fail(MODEL, { cutAfter: 500 });
    server.fail(MODEL, { corruptAt: 10 });
    await device.packs.download('mt-de-en');

    assert.deepEqual(server.ranges(MODEL), ['bytes=0-', 'bytes=0-', 'bytes=0-']);
    assert.deepEqual(new Uint8Array(await device.cache.get(MODEL)!.arrayBuffer()), bytesOf(900, 2));
  });

  it('is cancelled by an abort', async () => {
    server.fail(MODEL, { stallAfter: 100 });
    const controller = new AbortController();
    const running = device.packs.download('mt-de-en', {
      signal: controller.signal,
      onProgress: (received) => received > 700 && controller.abort(),
    });

    await assert.rejects(running, (error: PackError) => {
      assert.equal(error.state.state === 'failed' && error.state.failure, 'cancelled');
      return true;
    });
  });

  it('is installed with no network, after a reload too', async () => {
    await device.packs.download('mt-de-en');
    device.settings.offline = true;
    const reloaded = device.reload();

    assert.deepEqual(await reloaded.state('mt-de-en'), { state: 'ready', version: '1' });
    assert.equal((await reloaded.installed('mt-de-en'))?.id, 'mt-de-en');
    assert.equal((await reloaded.manifest()).packs.length, 3);
  });

  it('says evicted when the browser removed a file, also one of the engine, and repairs it', async () => {
    await device.packs.download('mt-de-en');
    device.cache.delete(WASM);

    assert.deepEqual(await device.packs.state('mt-de-en'), { state: 'failed', failure: 'evicted', received: 0 });
    assert.equal(await device.packs.installed('mt-de-en'), null);
    const before = server.ranges(MODEL).length;
    await device.packs.download('mt-de-en');
    assert.equal(server.ranges(MODEL).length, before);
    assert.deepEqual(await device.packs.state('mt-de-en'), { state: 'ready', version: '1' });
  });

  it('replaces the old version and keeps the files both use', async () => {
    await device.packs.download('mt-de-en');
    const next = server.file('/packs/de-en.eeee.model.gz', bytesOf(950, 5));
    server.publish([engine, { ...german, version: '2', files: [next, german.files[1]!] }]);
    await device.packs.download('mt-de-en');

    assert.equal(device.cache.has(MODEL), false);
    assert.equal(device.cache.has(VOCAB), true);
    assert.equal(server.ranges(VOCAB).length, 1);
    assert.deepEqual(await device.packs.state('mt-de-en'), { state: 'ready', version: '2' });
  });

  it('keeps the old version ready when the new one does not arrive', async () => {
    await device.packs.download('mt-de-en');
    const gone = { url: '/packs/gone.ffff.model.gz', bytes: 5, sha256: '0'.repeat(64) };
    server.publish([engine, { ...german, version: '2', files: [gone] }]);

    await assert.rejects(device.packs.download('mt-de-en'), PackError);

    assert.deepEqual(await device.packs.state('mt-de-en'), { state: 'ready', version: '1' });
  });

  it('can be removed, and the engine stays while another pack needs it', async () => {
    await device.packs.download('mt-de-en');
    await device.packs.download('mt-tr-en');
    assert.equal(await device.packs.usedBytes(), 700 + 900 + 200 + 300);

    await device.packs.remove('engine');
    assert.equal(device.cache.has(WASM), true);
    await device.packs.remove('mt-de-en');
    assert.deepEqual(await device.packs.state('mt-de-en'), { state: 'absent' });
    assert.equal(await device.packs.usedBytes(), 700 + 300);
    await device.packs.remove('mt-tr-en');
    await device.packs.remove('engine');
    assert.equal(device.cache.size, 0);
    assert.equal(await device.packs.usedBytes(), 0);
  });
});

describe('a partial big file', () => {
  const big = () => server.file('/packs/model.aaaa.gguf', bytesOf(2500), 1000);

  async function pausedAtOneChunk(): Promise<void> {
    server.publish([entry('lm', [big()], { resumable: true })]);
    server.fail('/packs/model.aaaa.gguf', { cutAfter: 1200 });
    server.fail('/packs/model.aaaa.gguf', { status: 410 });
    await assert.rejects(device.packs.download('lm'), PackError);
  }

  it('counts as used bytes and goes away with remove', async () => {
    await pausedAtOneChunk();
    assert.equal(await device.packs.usedBytes(), 1000);

    await device.packs.remove('lm');

    assert.equal(device.parts.size, 0);
    assert.equal(await device.packs.usedBytes(), 0);
  });

  it('of an older version goes away when the new one starts', async () => {
    await pausedAtOneChunk();
    const next = server.file('/packs/model.bbbb.gguf', bytesOf(1500, 9), 1000);
    server.publish([entry('lm', [next], { resumable: true, version: '2' })]);

    await device.packs.download('lm');

    assert.equal(device.parts.size, 0);
    assert.equal(await device.packs.usedBytes(), 1500);
  });

  it('can be removed while it downloads', async () => {
    server.publish([entry('lm', [big()], { resumable: true })]);
    server.fail('/packs/model.aaaa.gguf', { stallAfter: 1200 });
    let removed: Promise<void> | undefined;
    const running = device.packs.download('lm', {
      onProgress: (received) => {
        if (received >= 1000) removed ??= device.packs.remove('lm');
      },
    });

    await assert.rejects(running, PackError);
    await removed;

    assert.equal(device.parts.size, 0);
    assert.deepEqual(await device.packs.state('lm'), { state: 'absent' });
  });
});

describe('the list of packs', () => {
  it('has no answer with no network and no kept copy', async () => {
    device.settings.offline = true;

    await assert.rejects(device.packs.manifest(), /No list of packs/);
  });
});

const idsOf = async (packs: Pick<DevicePacks, 'listed'>) => (await packs.listed())?.packs.map(({ id }) => id);

describe('the list for sizes', () => {
  it('asks the server once in ten minutes, however often it is read', async () => {
    for (let i = 0; i < 5; i += 1) await device.packs.listed();
    assert.equal(device.listRequests(), 1);
    device.settings.now += 11 * 60_000;
    await device.packs.listed();
    assert.equal(device.listRequests(), 2);
  });

  it('answers from the kept copy at once when the server says nothing', async () => {
    await device.packs.listed();
    device.settings.silent = true;
    assert.deepEqual(await idsOf(device.reload()), ['mt-de-en', 'mt-tr-en', 'engine']);
  });

  it('gives a new list to the next reader when the old one was shown first', async () => {
    await device.packs.listed();
    const later = device.reload();
    server.publish([engine]);
    assert.equal((await idsOf(later))?.length, 3);
    await later.manifest();
    assert.deepEqual(await idsOf(later), ['engine']);
  });

  it('asks again after a first start with no network', async () => {
    device.settings.offline = true;
    assert.equal(await device.packs.listed(), null);
    device.settings.offline = false;
    assert.equal((await device.packs.listed())?.packs.length, 3);
  });
});
