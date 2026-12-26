import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { PackError } from '#app/lib/packs/client';
import type { PackState } from '#app/lib/packs/manifest';

import { CHUNK, createDevice, entry } from './fake-device';
import { bytesOf, startServer, type FakeServer } from './fake-server';

const MODEL = '/packs/model.aaaa.gguf';
const content = bytesOf(3500);

let server: FakeServer;
let device: ReturnType<typeof createDevice>;

const model = () =>
  entry('lm', [server.file(MODEL, content, CHUNK)], { kind: 'lm', resumable: true, runtime: 'wllama' });

beforeEach(async () => {
  server = await startServer();
  server.publish([model()]);
  device = createDevice(server);
});
afterEach(() => server.close());

async function failureOf(download: Promise<void>): Promise<PackState> {
  const error = await download.then(
    () => assert.fail('the download should not end ready'),
    (thrown: PackError) => thrown,
  );
  assert.ok(error instanceof PackError);
  return error.state;
}

const stored = () => device.big.get('model.aaaa.gguf');

describe('a big file', () => {
  it('is asked for with a range from the first request and lands under its name', async () => {
    const seen: number[] = [];
    await device.packs.download('lm', { onProgress: (received, total) => seen.push(received / total) });

    assert.deepEqual(server.ranges(MODEL), ['bytes=0-']);
    assert.deepEqual(stored(), content);
    assert.equal(device.parts.size, 0);
    assert.equal(seen.at(-1), 1);
    assert.equal(device.persisted(), 1);
    assert.deepEqual(await device.packs.state('lm'), { state: 'ready', version: '1' });
  });

  it('reports at most four times a second, and always the last number', async () => {
    device.settings.tickMs = 0;
    const seen: number[] = [];
    await device.packs.download('lm', { onProgress: (received) => seen.push(received) });

    // The first number, the end of the file, the end of the file in the job.
    assert.deepEqual(seen, [0, 3500, 3500]);
  });

  it('goes on at the last good chunk after a cut', async () => {
    server.fail(MODEL, { cutAfter: 2500 });
    await device.packs.download('lm');

    assert.deepEqual(server.ranges(MODEL), ['bytes=0-', 'bytes=2000-']);
    assert.deepEqual(stored(), content);
    assert.deepEqual(device.sleeps, [500]);
  });

  it('waits as long as a 429 says, at most a minute, and doubles the pause after a 503', async () => {
    server.fail(MODEL, { status: 429, retryAfter: 7 });
    server.fail(MODEL, { status: 429, retryAfter: 900 });
    server.fail(MODEL, { status: 503 });
    await device.packs.download('lm');

    assert.deepEqual(device.sleeps, [7000, 60_000, 2000]);
    assert.deepEqual(stored(), content);
  });

  it('asks again when the server gives no byte for too long', async () => {
    device.settings.stallMs = 50;
    server.fail(MODEL, { stallAfter: 1200 });
    await device.packs.download('lm');

    assert.deepEqual(server.ranges(MODEL), ['bytes=0-', 'bytes=1000-']);
    assert.deepEqual(stored(), content);
  });

  it('does not take a whole file for the rest of it', async () => {
    server.fail(MODEL, { cutAfter: 1500 });
    server.fail(MODEL, { ignoreRange: true }, 4);
    await device.packs.download('lm');

    assert.deepEqual(server.ranges(MODEL), ['bytes=0-', ...Array.from({ length: 5 }, () => 'bytes=1000-')]);
    assert.deepEqual(stored(), content);
  });

  it('fetches a wrong chunk again and keeps the good ones', async () => {
    server.fail(MODEL, { corruptAt: 1500 });
    await device.packs.download('lm');

    assert.deepEqual(server.ranges(MODEL), ['bytes=0-', 'bytes=1000-']);
    assert.deepEqual(stored(), content);
  });

  it('gives up with hash when a chunk stays wrong after three more tries', async () => {
    server.fail(MODEL, { corruptAt: 1500 }, 10);

    const state = await failureOf(device.packs.download('lm'));

    assert.deepEqual(state, { state: 'failed', failure: 'hash', received: 1000 });
    assert.equal(server.ranges(MODEL).length, 4);
  });

  it('gives up with network after six failures without a new chunk, and keeps the bytes', async () => {
    server.fail(MODEL, { cutAfter: 1200 });
    server.fail(MODEL, { cutAfter: 200 }, 5);

    const state = await failureOf(device.packs.download('lm'));

    assert.deepEqual(state, { state: 'failed', failure: 'network', received: 1000 });
    assert.equal(server.ranges(MODEL).length, 6);
    assert.equal(device.parts.get('model.aaaa.gguf')?.length, 1000);
    assert.deepEqual(await device.reload().state('lm'), { state: 'paused', received: 1000, total: 3500 });
  });

  it('fails at once when the file is gone from the server', async () => {
    server.fail(MODEL, { status: 404 });

    const state = await failureOf(device.packs.download('lm'));

    assert.deepEqual(state, { state: 'failed', failure: 'network', received: 0 });
    assert.equal(server.ranges(MODEL).length, 1);
  });

  it('keeps the bytes when the disk is full and goes on when there is room', async () => {
    device.settings.capacity = 2000;

    const state = await failureOf(device.packs.download('lm'));

    assert.deepEqual(state, { state: 'failed', failure: 'no-room', received: 2000 });
    assert.equal(server.ranges(MODEL).length, 1);
    device.settings.capacity = Number.POSITIVE_INFINITY;
    await device.packs.download('lm');
    assert.equal(server.ranges(MODEL).at(-1), 'bytes=2000-');
    assert.deepEqual(stored(), content);
  });

  it('pauses on abort and goes on from the last chunk later', async () => {
    server.fail(MODEL, { stallAfter: 2200 });
    const controller = new AbortController();
    const running = device.packs.download('lm', {
      signal: controller.signal,
      onProgress: (received) => received >= 2000 && controller.abort(),
    });

    const state = await failureOf(running);

    assert.deepEqual(state, { state: 'paused', received: 2000, total: 3500 });
    assert.deepEqual(await device.reload().state('lm'), state);
    await device.packs.download('lm');
    assert.equal(server.ranges(MODEL).at(-1), 'bytes=2000-');
    assert.deepEqual(stored(), content);
  });

  it('is ready when the last file arrived and the page closed before it could note that', async () => {
    server.fail(MODEL, { cutAfter: 1200 });
    server.fail(MODEL, { status: 410 });
    await assert.rejects(device.packs.download('lm'), PackError);
    device.parts.clear();
    device.big.set('model.aaaa.gguf', content);

    assert.deepEqual(await device.reload().state('lm'), { state: 'ready', version: '1' });
  });

  it('starts again when it is asked right after an abort', async () => {
    const controller = new AbortController();
    const first = device.packs.download('lm', { signal: controller.signal });
    controller.abort();
    const second = device.packs.download('lm');

    await assert.rejects(first, PackError);
    await second;
    assert.deepEqual(stored(), content);
  });

  it('counts the failures again from zero after a good chunk', async () => {
    server.fail(MODEL, { status: 503 }, 3);
    server.fail(MODEL, { cutAfter: 1200 });
    server.fail(MODEL, { status: 503 }, 3);
    await device.packs.download('lm');

    assert.deepEqual(stored(), content);
  });

  it('cuts back a part that is longer than what is good', async () => {
    device.parts.set('model.aaaa.gguf', Uint8Array.from([...content.subarray(0, 2000), 9, 9, 9]));
    server.fail(MODEL, { status: 410 });
    await assert.rejects(device.packs.download('lm'), PackError);
    assert.equal(device.parts.get('model.aaaa.gguf')?.length, 2000);

    device.parts.set('model.aaaa.gguf', bytesOf(4000, 8));
    await device.packs.download('lm');
    assert.deepEqual(stored(), content);
  });

  it('cuts a torn last chunk off before it goes on', async () => {
    device.parts.set('model.aaaa.gguf', Uint8Array.from([...content.subarray(0, 2000), 9, 9, 9]));
    await device.packs.download('lm');

    assert.deepEqual(server.ranges(MODEL), ['bytes=2000-']);
    assert.deepEqual(stored(), content);
  });
});

describe('who downloads', () => {
  it('leaves the pack alone while another tab holds its lock', async () => {
    device.locks.add('kenning-pack:lm');

    assert.deepEqual(await device.packs.state('lm'), { state: 'other-tab' });
    assert.deepEqual(await failureOf(device.packs.download('lm')), { state: 'other-tab' });
    assert.equal(server.seen.length, 0);
  });

  it('runs one job for two calls', async () => {
    await Promise.all([device.packs.download('lm'), device.packs.download('lm')]);

    assert.deepEqual(device.jobs, ['lm']);
  });

  it('goes on for the caller who stayed when another one gives up', async () => {
    const controller = new AbortController();
    const first = device.packs.download('lm', { signal: controller.signal });
    const second = device.packs.download('lm');
    controller.abort();

    await assert.rejects(first, PackError);
    await second;
    assert.deepEqual(stored(), content);
  });
});
