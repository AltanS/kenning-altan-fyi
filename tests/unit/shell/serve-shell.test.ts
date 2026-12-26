/**
 * The app document as Express sends it.
 *
 * It is one file for everybody, so it must say nothing about the reader and leave
 * no cookie, and its policy must be the one that belongs to exactly these bytes.
 */
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { request } from 'node:http';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import express, { type Express } from 'express';

import { readBuiltShell, serveAssets, serveShell } from '#app/lib/shell/serve-shell.server';
import { describeShell, scriptHash } from '#app/lib/shell/shell-file';
import { listening } from './listen';

const INLINE = 'start()';
const HTML = `<!DOCTYPE html><title>Kenning</title><script>${INLINE}</script>`;

let build = '';

before(async () => {
  build = await mkdtemp(join(tmpdir(), 'kenning-shell-'));
  await mkdir(join(build, 'client/assets'), { recursive: true });
  await writeFile(join(build, 'shell.html'), HTML);
  await writeFile(join(build, 'shell.json'), JSON.stringify(describeShell({ html: HTML, files: ['/assets/a.js'] })));
  await writeFile(join(build, 'client/assets/engine.worker-1a2b.js'), 'work()');
});

after(() => rm(build, { recursive: true, force: true }));

function appOf(directory: string): Express {
  const app = express();
  app.use(serveShell(readBuiltShell(directory)));
  app.use('/assets', serveAssets(directory));
  app.use((_req, res) => {
    res.status(418).send('not the shell');
  });
  return app;
}

describe('the app document', () => {
  it('is the same bytes for every app address, and sets no cookie', async () => {
    await listening(appOf(build), async (origin) => {
      for (const path of ['/', '/practice', '/lists/abc-123', '/?q=Haus']) {
        const answer = await fetch(origin + path, { headers: { Cookie: 'session=somebody' } });
        assert.equal(await answer.text(), HTML, path);
        assert.equal(answer.headers.get('set-cookie'), null, path);
        assert.equal(answer.headers.get('cache-control'), 'no-cache', path);
      }
    });
  });

  it('is enforced to run its own inline script and no other', async () => {
    await listening(appOf(build), async (origin) => {
      const policy = (await fetch(origin)).headers.get('Content-Security-Policy') ?? '';
      assert.ok(policy.includes(scriptHash(INLINE)), policy);
      assert.doesNotMatch(policy.split('; ').find((part) => part.startsWith('script-src')) ?? '', /'unsafe-(?:inline|eval)'/);
    });
  });

  it('costs an empty answer when the browser has it already', async () => {
    await listening(appOf(build), async (origin) => {
      const etag = (await fetch(origin)).headers.get('etag') ?? '';
      // Not `fetch`: it adds `Cache-Control: no-cache` to such a request, which a browser does not.
      const status = await new Promise((resolve) => {
        request(origin, { headers: { 'If-None-Match': etag } }, (again) => resolve(again.resume().statusCode)).end();
      });
      assert.equal(status, 304);
    });
  });

  it('does not answer for a server page, an API or a form', async () => {
    await listening(appOf(build), async (origin) => {
      assert.equal((await fetch(`${origin}/account`)).status, 418);
      assert.equal((await fetch(`${origin}/api/me`)).status, 418);
      assert.equal((await fetch(`${origin}/settings`, { method: 'POST' })).status, 418);
    });
  });
});

describe('a worker script', () => {
  it('comes with a policy of its own, because the policy of the page ends at the worker', async () => {
    await listening(appOf(build), async (origin) => {
      const answer = await fetch(`${origin}/assets/engine.worker-1a2b.js`);
      const policy = answer.headers.get('Content-Security-Policy') ?? '';
      assert.equal(await answer.text(), 'work()');
      assert.match(policy, /default-src 'none'/);
      assert.match(policy, /script-src [^;]*'wasm-unsafe-eval'/);
      assert.doesNotMatch(policy, /'unsafe-(?:inline|eval)'/);
      assert.doesNotMatch(policy, /https?:/, 'an engine must not reach another host with the text of a reader');
    });
  });
});

describe('a build that does not fit together', () => {
  it('stops the server at its start', async () => {
    const broken = await mkdtemp(join(tmpdir(), 'kenning-shell-'));
    try {
      await writeFile(join(broken, 'shell.html'), `${HTML} `);
      await writeFile(join(broken, 'shell.json'), JSON.stringify(describeShell({ html: HTML, files: [] })));
      assert.throws(() => readBuiltShell(broken), /Build again/);
    } finally {
      await rm(broken, { recursive: true, force: true });
    }
  });
});
