/**
 * Guards what `public/sw.js`, the hand-written service worker, keeps and answers.
 *
 * THE GUARANTEE IS THE OLD ONE. This app tells people what a word means, and an
 * answer of the server from a cache cannot be told from a live one. A page that
 * was written for one reader must not reach the next one. So the worker keeps the
 * static document and the files of the build, and nothing else, ever. The packs a
 * reader downloaded are kept by the app, and the worker only reads them.
 *
 * It used to be checked by searching the file for the lines that did it. The
 * worker is run here instead, with a network and caches that the test holds.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { PACKS_CACHE } from '#app/lib/packs/manifest';
import { APP_PATHS, ISOLATION_HEADER } from '#app/lib/shell/contract';
import { describeShell, doorDocument } from '#app/lib/shell/shell-file';
import { fillServiceWorker } from '../../scripts/build-precache';
import { newCaches, ORIGIN, runWorker, type SandboxOptions, type WorkerSandbox } from './shell/service-worker-sandbox';

const readRepoFile = (path: string): string => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');

const WORKER_SOURCE = readRepoFile('public/sw.js');
const HTML = '<!DOCTYPE html><script>start()</script>';
const ASSETS = ['/assets/a-1.js', '/icons/icon-192.png'];
const SHELL = describeShell({ html: HTML, files: ASSETS });
const SOURCE = fillServiceWorker({ source: WORKER_SOURCE, shell: SHELL, doorDocument: doorDocument('/assets/gate.worker-1.js') });
const STATIC_CACHE = 'static-v4';

/** A server that has this build, and answers every other address with its own name. */
function thisBuild(url: URL): Promise<Response> {
  if (url.pathname === '/') return Promise.resolve(new Response(HTML));
  if (url.pathname === '/precache.json') {
    return Promise.resolve(Response.json({ version: 1, stamp: SHELL.stamp, assets: ASSETS }));
  }
  return Promise.resolve(new Response(`live ${url.pathname}`));
}

const noNetwork = (): Promise<Response> => Promise.reject(new TypeError('Failed to fetch'));

/** A worker that is installed and active, whose network a test can then take away. */
async function installed(options: Partial<SandboxOptions> = {}): Promise<{ worker: WorkerSandbox; goOffline: () => void }> {
  let network = options.network ?? thisBuild;
  const worker = runWorker({ source: SOURCE, ...options, network: (url) => network(url) });
  await worker.fire('install');
  await worker.fire('activate');
  worker.asked.length = 0;
  return {
    worker,
    goOffline: () => {
      network = noNetwork;
    },
  };
}

const navigate = { mode: 'navigate' };

describe('an app screen', () => {
  const addresses = APP_PATHS.map((path) => path.replaceAll(/:\w+/g, 'abc-123'));

  it('comes from the cache, for every path of the contract, and asks the network nothing', async () => {
    const { worker, goOffline } = await installed();
    goOffline();
    for (const address of addresses) {
      const answer = await worker.ask(address, navigate);
      assert.equal(await answer?.text(), HTML, address);
    }
    assert.deepEqual(worker.asked, []);
  });

  it('comes from the cache with a query too, because an old /?q= link is still an app screen', async () => {
    const { worker, goOffline } = await installed();
    goOffline();
    assert.equal(await (await worker.ask('/?q=Haus', navigate))?.text(), HTML);
  });

  it('is a page that says what is wrong when the browser has thrown everything away', async () => {
    const { worker, goOffline } = await installed();
    goOffline();
    worker.caches.byName.clear();
    const answer = await worker.ask('/practice', navigate);
    assert.match((await answer?.text()) ?? '', /No internet connection/);
    assert.equal(answer?.headers.get(ISOLATION_HEADER.name), ISOLATION_HEADER.value);
  });
});

describe('a server page', () => {
  it('is the answer of the server, whatever its status', async () => {
    const { worker } = await installed({
      network: (url) => (url.pathname === '/account' ? Promise.resolve(new Response('broken', { status: 500 })) : thisBuild(url)),
    });
    const answer = await worker.ask('/account', navigate);
    assert.equal(answer?.status, 500);
  });

  it('leads to the offline screen, with the way back, when the server does not answer', async () => {
    const { worker, goOffline } = await installed();
    goOffline();
    const answer = await worker.ask('/browse/explanations?page=2', navigate);
    assert.equal(answer?.status, 302);
    assert.equal(answer?.headers.get('location'), `${ORIGIN}/offline?next=%2Fbrowse%2Fexplanations%3Fpage%3D2`);
  });

  it('leads there after four seconds of silence too', async () => {
    const waits: number[] = [];
    const { worker } = await installed({
      network: (url) => (url.pathname === '/account' ? new Promise(() => undefined) : thisBuild(url)),
      setTimeout: (callback, ms) => {
        waits.push(ms);
        queueMicrotask(callback);
        return 1;
      },
    });
    assert.equal((await worker.ask('/account', navigate))?.status, 302);
    assert.deepEqual(waits, [4000]);
  });
});

describe('what the worker keeps', () => {
  /** Every one of these is live data, or a page for one reader. */
  const NEVER_KEPT = [
    '/practice.data',
    '/_root.data',
    '/api/me',
    '/api/translation/99a991dc-8e80-4b65-82e5-effbbaf84269',
    '/api/translation/99a991dc-8e80-4b65-82e5-effbbaf84269/retry',
    '/api/v2/sync/pull',
    '/packs/manifest.json',
    '/assets/a-1.js?v=2',
    '/sw.js',
    '/precache.json',
  ];
  for (const path of NEVER_KEPT) {
    it(`leaves ${path} to the network`, async () => {
      const { worker } = await installed();
      assert.equal(await worker.ask(path), null);
    });
  }

  it('is the document and the files of the build, also after every kind of page was read', async () => {
    const { worker } = await installed();
    const pages = ['/', '/practice', '/account', '/sign-in', '/sign-out', '/settings', '/browse/explanations', '/legal/privacy'];
    for (const page of pages) await worker.ask(page, navigate);
    for (const path of [...NEVER_KEPT, '/assets/late-2.js', '/packs/en-de.3f2a9c1d.bin']) await worker.ask(path);

    const kept = [...worker.caches.byName].flatMap(([name, cache]) => [...cache.held.keys()].map((url) => `${name} ${new URL(url).pathname}`));
    assert.deepEqual(kept.toSorted(), [
      `shell-${SHELL.stamp} /`,
      'static-v4 /assets/a-1.js',
      'static-v4 /icons/icon-192.png',
      'sw-meta /__sw-manifest-current',
      'sw-meta /__sw-meta',
    ]);
  });

  it('is not read for another method or another site', async () => {
    const { worker } = await installed();
    assert.equal(await worker.ask('/sign-out', { method: 'POST', ...navigate }), null);
    assert.equal(await worker.ask('https://matomo.example.test/assets/a-1.js'), null);
  });
});

describe('a file of the build', () => {
  it('comes from the cache, with the isolation header even when an older worker kept it without one', async () => {
    const { worker, goOffline } = await installed();
    goOffline();
    const answer = await worker.ask('/assets/a-1.js');
    assert.equal(await answer?.text(), 'live /assets/a-1.js');
    assert.equal(answer?.headers.get(ISOLATION_HEADER.name), ISOLATION_HEADER.value);
  });
});

describe('a language pack or a part of an engine', () => {
  const PACK = '/packs/engine.3f2a9c1d.wasm';

  it('comes from the copy that the app has kept, with no network', async () => {
    const { worker, goOffline } = await installed();
    await (await worker.caches.open(PACKS_CACHE)).put(PACK, new Response('kept'));
    goOffline();
    const answer = await worker.ask(PACK);
    assert.equal(await answer?.text(), 'kept');
    assert.equal(answer?.headers.get(ISOLATION_HEADER.name), ISOLATION_HEADER.value);
  });

  it('comes from the network when there is no copy, and is not stored', async () => {
    const { worker } = await installed();
    assert.equal(await (await worker.ask(PACK))?.text(), `live ${PACK}`);
    assert.ok(!worker.caches.byName.has(PACKS_CACHE), 'only the app decides what stays on the device');
  });

  it('is left alone when a download asks for a range, even with a copy', async () => {
    const { worker } = await installed();
    await (await worker.caches.open(PACKS_CACHE)).put(PACK, new Response('kept'));
    assert.equal(await worker.ask(PACK, { headers: new Headers({ Range: 'bytes=0-' }) }), null);
  });

  it('is not the list of packs, which only the server knows', async () => {
    const { worker } = await installed();
    await (await worker.caches.open(PACKS_CACHE)).put('/packs/manifest.json', new Response('old list'));
    assert.equal(await worker.ask('/packs/manifest.json'), null);
  });
});

describe('the install', () => {
  const failing = (network: (url: URL) => Promise<Response>): WorkerSandbox => runWorker({ source: SOURCE, network });

  const failures = {
    'the document of another build': (url: URL) => (url.pathname === '/' ? Promise.resolve(new Response(`${HTML} `)) : thisBuild(url)),
    'the file list of another build': (url: URL) =>
      url.pathname === '/precache.json' ?
        Promise.resolve(Response.json({ version: 1, stamp: '000000000000', assets: ASSETS }))
      : thisBuild(url),
    'a file that is missing': (url: URL) =>
      url.pathname === '/assets/a-1.js' ? Promise.resolve(new Response('no', { status: 404 })) : thisBuild(url),
  } satisfies Record<string, SandboxOptions['network']>;
  for (const [name, network] of Object.entries(failures)) {
    it(`refuses ${name}, so the worker of before keeps serving`, async () => {
      const worker = failing(network);
      await assert.rejects(worker.fire('install'), /install:/);
      assert.equal(worker.hasSkippedWaiting(), false);
      assert.equal(worker.caches.byName.get('sw-meta')?.held.size ?? 0, 0, 'the app would call the device ready for offline use');
    });
  }

  it('takes over when everything is there', async () => {
    const { worker } = await installed();
    assert.equal(worker.hasSkippedWaiting(), true);
  });
});

describe('the change from one build to the next', () => {
  it('drops the old documents and pages, keeps the files of an open tab, and never touches a pack', async () => {
    const caches = newCaches();
    for (const name of ['pages-v3', 'static-v3', 'shell-000000000000', 'packs-models', 'packs-engines']) {
      await (await caches.open(name)).put('/x', new Response('x'));
    }
    const before = await caches.open(STATIC_CACHE);
    await before.put('/assets/of-the-open-tab-1.js', new Response('old'));
    await before.put('/assets/of-long-ago-1.js', new Response('older'));
    const meta = await caches.open('sw-meta');
    await meta.put('/__sw-meta', Response.json({ stamp: 'before', installedAt: 1, count: 1 }));
    await meta.put('/__sw-manifest-current', Response.json(['/assets/of-the-open-tab-1.js']));

    await installed({ caches });

    assert.deepEqual([...caches.byName.keys()].toSorted(), [
      'packs-engines',
      'packs-models',
      `shell-${SHELL.stamp}`,
      'static-v4',
      'sw-meta',
    ]);
    const files = [...before.held.keys()].map((url) => new URL(url).pathname);
    assert.deepEqual(files.toSorted(), ['/assets/a-1.js', '/assets/of-the-open-tab-1.js', '/icons/icon-192.png']);
  });
});

describe('docs/sw-kill.js, the stop switch', () => {
  it('empties the app, reloads its pages, answers nothing, and keeps every pack', async () => {
    const caches = newCaches();
    for (const name of ['static-v4', `shell-${SHELL.stamp}`, 'sw-meta', 'packs-models']) await caches.open(name);
    const reloaded: string[] = [];
    const page = { url: `${ORIGIN}/practice`, navigate: (url: string) => Promise.resolve(void reloaded.push(url)) };
    const worker = runWorker({ source: readRepoFile('docs/sw-kill.js'), network: thisBuild, caches, pages: [page] });

    await worker.fire('install');
    await worker.fire('activate');

    assert.deepEqual([...caches.byName.keys()], ['packs-models']);
    assert.deepEqual(reloaded, [page.url]);
    assert.equal(await worker.ask('/', navigate), null);
  });
});

describe('the worker file', () => {
  it('uses no em dash', () => {
    assert.ok(!WORKER_SOURCE.includes('\u2014'), 'Never use em dashes, use a comma instead.');
  });
});
