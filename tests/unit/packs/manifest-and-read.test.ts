import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { gzipSync } from 'node:zlib';

import { parseManifest } from '#app/lib/packs/manifest-schema';
import { fileNameOf, PackFileMissing, readPackFile, servePacksFromCache } from '#app/lib/packs/read';

import { entry } from './fake-device';

const hash = 'a'.repeat(64);
const file = { url: '/packs/x.wasm', bytes: 10, sha256: hash };

const idsOf = (packs: object[]) =>
  parseManifest(JSON.stringify({ manifestVersion: 1, generatedAt: 'now', packs }))?.packs.map((pack) => pack.id);

describe('the manifest', () => {
  it('drops a broken or unknown entry and keeps the rest', () => {
    const chunked = { ...file, chunk: 4, chunkSha256: [hash, hash, hash] };
    const good = entry('good', [file]);
    const ids = idsOf([
      good,
      { ...good, id: 'new-kind', kind: 'video' },
      entry('outside', [{ ...file, url: '/api/x' }]),
      entry('climbs', [{ ...file, url: '/packs/../x' }]),
      entry('no-chunks', [file], { resumable: true }),
      entry('few-chunks', [{ ...chunked, chunkSha256: [hash, hash] }], { resumable: true }),
      entry('chunked', [chunked], { resumable: true }),
    ]);

    assert.deepEqual(ids, ['good', 'chunked']);
  });

  it('is null when the text is no manifest', () => {
    assert.equal(parseManifest('<html>'), null);
    assert.equal(parseManifest('{"manifestVersion":2,"generatedAt":"","packs":[]}'), null);
  });
});

const text = (data: ArrayBuffer) => new TextDecoder().decode(data);

describe('reading a pack file', () => {
  const kept = new Map([
    ['/packs/a.gz', gzipSync('hello')],
    ['/packs/b.wasm', Buffer.from('raw')],
  ]);
  const open = async () => ({
    async match(request: RequestInfo | URL): Promise<Response | undefined> {
      const found = kept.get(String(request));
      return found && new Response(Uint8Array.from(found));
    },
  });

  it('unpacks a .gz file and leaves the others', async () => {
    assert.equal(text(await readPackFile('/packs/a.gz', open)), 'hello');
    assert.equal(text(await readPackFile('/packs/b.wasm', open)), 'raw');
    await assert.rejects(readPackFile('/packs/c', open), PackFileMissing);
  });

  it('takes the last path segment as the name on the device', () => {
    assert.equal(fileNameOf('/packs/litert-lm.12345678/a.wasm'), 'a.wasm');
  });

  it('answers /packs/ requests from the cache by path, and passes the others on', async () => {
    const network: string[] = [];
    const scope = {
      fetch: async (input: RequestInfo | URL): Promise<Response> => {
        network.push(String(input));
        return new Response('net');
      },
    };
    servePacksFromCache(scope, open);

    assert.equal(await (await scope.fetch('https://host.test/packs/b.wasm?v=1')).text(), 'raw');
    assert.equal(await (await scope.fetch('/packs/unknown')).text(), 'net');
    assert.equal(await (await scope.fetch('/api/build')).text(), 'net');
    assert.deepEqual(network, ['/packs/unknown', '/api/build']);
  });
});
