/**
 * `/packs/`, the files that a reader downloads on purpose.
 *
 * A download of gigabytes only survives a bad line by byte ranges, and a range is
 * only right over bytes that nobody has compressed on the way.
 */
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import express, { type Express } from 'express';

import { MAX_LARGE_DOWNLOADS, servePacks } from '#app/lib/shell/serve-packs.server';
import { listening } from './listen';

/** Larger than the buffers between the two ends, so an unread download stays open. */
const LARGE = 40_000_000;
const PACK = 'en-de.3f2a9c1d.bin';
const LARGE_PACK = 'model.0a1b2c3d.gguf';

describe('servePacks', () => {
  let directory = '';

  function app(): Express {
    return express()
      .use('/packs/', servePacks({ directory, largeFileBytes: LARGE - 1 }))
      .use((_req, res) => {
        res.send('the app');
      });
  }

  before(async () => {
    directory = await mkdtemp(join(tmpdir(), 'kenning-packs-'));
    await writeFile(join(directory, PACK), '0123456789');
    await writeFile(join(directory, 'manifest.json'), '{}');
    await writeFile(join(directory, LARGE_PACK), Buffer.alloc(LARGE));
  });
  after(() => rm(directory, { recursive: true, force: true }));

  it('sends a hashed file that may be kept for ever and must not be transformed', () =>
    listening(app(), async (origin) => {
      const answer = await fetch(`${origin}/packs/${PACK}`);
      assert.equal(await answer.text(), '0123456789');
      assert.equal(answer.headers.get('cache-control'), 'public, max-age=31536000, immutable, no-transform');
      assert.equal(answer.headers.get('content-encoding'), null);
      assert.equal(answer.headers.get('set-cookie'), null);
    }));

  it('sends a part of a file, so a download can go on after a cut', () =>
    listening(app(), async (origin) => {
      const answer = await fetch(`${origin}/packs/${PACK}`, { headers: { Range: 'bytes=4-' } });
      assert.equal(answer.status, 206);
      assert.equal(answer.headers.get('content-range'), 'bytes 4-9/10');
      assert.equal(await answer.text(), '456789');
    }));

  it('asks a browser to check the manifest every time', () =>
    listening(app(), async (origin) => {
      const answer = await fetch(`${origin}/packs/manifest.json`);
      assert.equal(answer.headers.get('cache-control'), 'no-cache');
    }));

  it('answers 404 for a missing file, a folder, a write and a path out of the folder, and never the app', () =>
    listening(app(), async (origin) => {
      const statuses = await Promise.all([
        fetch(`${origin}/packs/nothing.bin`),
        fetch(`${origin}/packs/`),
        fetch(`${origin}/packs/${PACK}`, { method: 'POST' }),
        fetch(`${origin}/packs/%2e%2e%2f%2e%2e%2fetc%2fpasswd`),
      ]);
      for (const answer of statuses) assert.ok(answer.status === 404 || answer.status === 403, `${answer.url} ${answer.status}`);
      for (const answer of statuses) assert.notEqual(await answer.text(), 'the app');
    }));

  it('answers 404 when the folder is not there at all', () =>
    listening(express().use('/packs/', servePacks({ directory: join(directory, 'absent') })), async (origin) => {
      assert.equal((await fetch(`${origin}/packs/manifest.json`)).status, 404);
    }));

  it('stops one address at its limit of large files, and lets it go on when one has ended', () =>
    listening(app(), async (origin) => {
      const large = (): Promise<Response> => fetch(`${origin}/packs/${LARGE_PACK}`);
      const open = await Promise.all(Array.from({ length: MAX_LARGE_DOWNLOADS }, large));
      assert.deepEqual(open.map((answer) => answer.status), Array.from(open, () => 200));

      const refused = await large();
      assert.equal(refused.status, 429);
      assert.ok(Number(refused.headers.get('retry-after')) > 0);
      assert.equal((await fetch(`${origin}/packs/${PACK}`)).status, 200, 'a small file is never refused');

      await open[0]?.arrayBuffer();
      const next = await large();
      assert.equal(next.status, 200);
      await Promise.all([next, ...open.slice(1)].map((answer) => answer.body?.cancel()));
    }));
});
