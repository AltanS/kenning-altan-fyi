/**
 * What a gate and a door may reach.
 *
 * WHEN A TEST HERE FAILS, A KEY CAN GO TO THE WRONG PLACE. A gate holds the key of the learner's account, and the
 * only thing that stops a mistake inside it from sending the key elsewhere is this policy. Three things write it:
 * the rule, the server, and the service worker. One list of targets goes through all three.
 */
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import express, { type Express } from 'express';

import { doorPolicy, doorSources, FIXED_TARGETS, GATE_FILE, gatePolicy, gateSources, gateTargetOf } from '#app/lib/ai/model/gate-rpc';
import { DIALECTS } from '#app/lib/ai/model/port';
import { ISOLATION_HEADER } from '#app/lib/shell/contract';
import { CLOSED_POLICY, POLICY_HEADER } from '#app/lib/shell/policy';
import { isolate } from '#app/lib/shell/request-rules.server';
import { serveAssets, serveDoor } from '#app/lib/shell/serve-shell.server';
import { describeShell, doorDocument, gateFileOf } from '#app/lib/shell/shell-file';
import { fillServiceWorker } from '../../../scripts/build-precache';
import { listening } from './listen';
import { runWorker, type WorkerSandbox } from './service-worker-sandbox';

/** 253 characters, the longest that a name can be. */
const LONG_NAME = [...Array.from({ length: 25 }, () => 'a'.repeat(9)), 'com'].join('.');

/** Target, and what its gate may reach. */
const GATES: readonly (readonly [string, string])[] = [
  ...Object.entries(FIXED_TARGETS),
  ['loopback:11434', 'http://localhost:11434 http://127.0.0.1:11434'],
  ['loopback:80', 'http://localhost:80 http://127.0.0.1:80'],
  ['loopback:65535', 'http://localhost:65535 http://127.0.0.1:65535'],
  ['https://ai.example.org', 'https://ai.example.org'],
  ['https://ai.example.org:8443', 'https://ai.example.org:8443'],
  ['https://ollama.tail1234.ts.net', 'https://ollama.tail1234.ts.net'],
  ['https://192.168.1.10:8443', 'https://192.168.1.10:8443'],
  ['https://xn--mnchen-3ya.example', 'https://xn--mnchen-3ya.example'],
  [`https://${LONG_NAME}`, `https://${LONG_NAME}`],
];

const DOORS: readonly (readonly [string, string])[] = [
  ...['http://192.168.1.10:11434', 'http://10.0.0.5', 'http://172.16.0.1:1234', 'http://172.31.255.254', 'http://169.254.7.7:8000'].map((at) => [at, at] as const),
  ...['http://100.64.0.5:11434', 'http://100.127.0.1', 'http://nas:11434', 'http://ollama.local:11434', 'http://box.home.arpa', 'http://gpu.lan', 'http://llm.corp.internal:8080'].map(
    (at) => [at, at] as const,
  ),
  ['loopback:11434', 'http://localhost:11434 http://127.0.0.1:11434'],
];

/** Neither a gate nor a door starts with one of these. */
const REFUSED: readonly string[] = [
  '',
  'evil',
  'toString',
  '__proto__',
  'constructor',
  'OpenRouter',
  'openrouter ',
  'openrouter\nhttps://evil.example',
  'https://',
  'https://*',
  'https://*.example.org',
  'https:ai.example.org',
  'https://a b',
  "https://a';",
  'https://a.example/path',
  'https://a.example/',
  'https://a.example?x',
  'https://a.example#x',
  'https://user@a.example',
  'https://A.example',
  'https://münchen.example',
  'https://a..example',
  'https://-a.example',
  'https://a.example.',
  'https://a.example:0',
  'https://a.example:65536',
  'https://a.example:080',
  'https://a.example:',
  'https://a.example:1:2',
  'https://a.example https://evil.example',
  'https://a.example;script-src *',
  'https://a.example,https://evil.example',
  'https://a.example\n',
  'https://$1',
  `https://${LONG_NAME}a`,
  'https://localhost',
  'https://localhost:8443',
  'https://127.0.0.1:8443',
  'https://[::1]:11434',
  'loopback:',
  'loopback:0',
  'loopback:7',
  'loopback:65536',
  'loopback:99999',
  'loopback:123456',
  'loopback:011434',
  'loopback:11434 https://evil.example',
  'loopback:11434/x',
  'http://8.8.8.8',
  'http://example.org',
  'http://localhost:11434',
  'http://127.0.0.1:11434',
  'http://[::1]:11434',
  'http://192.168.1.10:11434/v1',
  'http://192.168.1.10.evil.example',
  'http://172.15.0.1',
  'http://172.32.0.1',
  'http://100.63.0.1',
  'http://100.128.0.1',
  'http://1010.0.0.1',
  'http://local.evil.example',
  'ws://nas:11434',
  'file:///etc/passwd',
];

const gateText = (sources: string): string => `default-src 'none'; script-src 'self'; connect-src ${sources}`;
const doorText = (sources: string): string => `${gateText(sources)}; frame-ancestors 'self'; base-uri 'none'; form-action 'none'`;

const GATE_PATH = '/assets/gate.worker-Ab_1-x.js';
const FILES = [GATE_PATH, '/assets/entry-1.js'];
const DOOR = doorDocument(GATE_PATH);
const HTML = '<!DOCTYPE html><script>start()</script>';
const SHELL = describeShell({ html: HTML, files: FILES });
const gateAt = (target: string): string => `${GATE_PATH}?to=${encodeURIComponent(target)}`;
const doorAt = (target: string): string => `/door?to=${encodeURIComponent(target)}`;

interface Answered {
  status: number;
  policy: string | null;
  isolation: string | null;
  text: string;
}

async function read(answer: Response | null): Promise<Answered> {
  assert.ok(answer, 'nobody answered');
  return {
    status: answer.status,
    policy: answer.headers.get(POLICY_HEADER),
    isolation: answer.headers.get(ISOLATION_HEADER.name),
    text: await answer.text(),
  };
}

/** What both the server and the service worker have to answer. */
async function checkAll(ask: (address: string) => Promise<Answered>): Promise<void> {
  const isolation = ISOLATION_HEADER.value;
  for (const [target, sources] of GATES) {
    assert.deepEqual(await ask(gateAt(target)), { status: 200, policy: gateText(sources), isolation, text: 'gate()' }, target);
  }
  for (const [target, sources] of DOORS) {
    assert.deepEqual(await ask(doorAt(target)), { status: 200, policy: doorText(sources), isolation, text: DOOR }, target);
  }
  for (const target of REFUSED) {
    for (const address of [gateAt(target), doorAt(target)]) {
      assert.deepEqual(await ask(address), { status: 400, policy: null, isolation, text: '' }, address);
    }
  }
  const crossed = [...DOORS.filter(([target]) => target.startsWith('http://')).map(([target]) => gateAt(target)), doorAt('openrouter'), doorAt('https://nas')];
  for (const address of [...crossed, '/door']) assert.equal((await ask(address)).status, 400, address);
}

describe('the rule', () => {
  it('gives a gate the one address of its target', () => {
    for (const [target, sources] of GATES) {
      assert.equal(gatePolicy(target), gateText(sources), target);
      assert.deepEqual(gateSources(target), sources.split(' '), target);
    }
  });

  it('gives a door plain http to a private host, or loopback, and nothing else', () => {
    for (const [target, sources] of DOORS) {
      assert.equal(doorPolicy(target), doorText(sources), target);
      assert.deepEqual(doorSources(target), sources.split(' '), target);
    }
    for (const [target] of GATES) if (!target.startsWith('loopback:')) assert.equal(doorPolicy(target), null, target);
  });

  it('refuses everything else', () => {
    for (const target of REFUSED) assert.deepEqual([gatePolicy(target), doorPolicy(target)], [null, null], target);
  });

  it('reaches the address of every provider that has a gate', () => {
    for (const { provider, baseUrl } of DIALECTS) {
      if (baseUrl === null) continue;
      const fromAddress = gateTargetOf(new URL(baseUrl));
      assert.ok('target' in fromAddress, provider);
      const target = provider in FIXED_TARGETS ? provider : fromAddress.target;
      assert.ok(gateSources(target)?.includes(new URL(baseUrl).origin), `the gate of "${provider}" cannot reach ${baseUrl}`);
    }
  });
});

const typed = (address: string) => gateTargetOf(new URL(address));

describe('an address that the learner types', () => {
  it('becomes a target, whatever its path and its letters', () => {
    assert.deepEqual(typed('http://localhost:11434/v1'), { target: 'loopback:11434', kind: 'gate' });
    assert.deepEqual(typed('HTTP://127.0.0.1:1234'), { target: 'loopback:1234', kind: 'gate' });
    assert.deepEqual(typed('http://localhost/v1'), { target: 'loopback:80', kind: 'gate' });
    assert.deepEqual(typed('https://AI.Example.org:443/v1'), { target: 'https://ai.example.org', kind: 'gate' });
    assert.deepEqual(typed('http://192.168.1.10:11434/v1/'), { target: 'http://192.168.1.10:11434', kind: 'door' });
    assert.deepEqual(typed('http://nas:11434'), { target: 'http://nas:11434', kind: 'door' });
  });

  it('says why it cannot be one', () => {
    assert.deepEqual(typed('http://[::1]:11434/v1'), { refused: 'ipv6-loopback' });
    assert.deepEqual(typed('http://example.org/v1'), { refused: 'public-http' });
    assert.deepEqual(typed('ftp://example.org/'), { refused: 'not-http' });
    assert.deepEqual(typed('https://localhost:8443'), { refused: 'bad-host' });
    assert.deepEqual(typed('https://my_server.example'), { refused: 'bad-host' });
  });
});

describe('the server', () => {
  let build = '';

  before(async () => {
    build = await mkdtemp(join(tmpdir(), 'kenning-gates-'));
    await mkdir(join(build, 'client/assets'), { recursive: true });
    await writeFile(join(build, 'client', GATE_PATH), 'gate()');
    await writeFile(join(build, 'client/assets/entry-1.js'), 'start()');
  });

  after(() => rm(build, { recursive: true, force: true }));

  function app(): Express {
    const server = express();
    server.use(isolate);
    server.use('/assets', serveAssets(build));
    server.get('/door', serveDoor(DOOR));
    return server;
  }

  it('writes the policy of each target, and no script for a wrong one', async () => {
    await listening(app(), (origin) => checkAll(async (address) => read(await fetch(origin + address))));
  });

  it('lets no browser keep the answer, because the next target gets another policy', async () => {
    await listening(app(), async (origin) => {
      for (const address of [gateAt('openai'), doorAt('http://nas')]) {
        assert.equal((await fetch(origin + address)).headers.get('cache-control'), 'no-store', address);
      }
      assert.match((await fetch(`${origin}/assets/entry-1.js`)).headers.get('cache-control') ?? '', /immutable/);
    });
  });

  it('gives the file without a target a policy that reaches nothing', async () => {
    await listening(app(), async (origin) => {
      assert.equal((await read(await fetch(origin + GATE_PATH))).policy, CLOSED_POLICY);
      // Another spelling of the same file name gets past the first look, and still no policy comes of a wrong target.
      const spelled = GATE_PATH.replace('gate', '%67ate');
      assert.equal((await read(await fetch(`${origin}${spelled}?to=evil`))).policy, CLOSED_POLICY);
      assert.equal((await read(await fetch(`${origin}${spelled}?to=openai`))).policy, gatePolicy('openai'));
    });
  });
});

describe('the service worker, with no network', () => {
  const navigate = { mode: 'navigate' };

  async function offline(): Promise<WorkerSandbox> {
    let isOnline = true;
    const source = await readFile(new URL('../../../public/sw.js', import.meta.url), 'utf8');
    const worker = runWorker({
      source: fillServiceWorker({ source, shell: SHELL, doorDocument: DOOR }),
      network: ({ pathname }) => {
        if (!isOnline) return Promise.reject(new TypeError('Failed to fetch'));
        if (pathname === '/') return Promise.resolve(new Response(HTML));
        if (pathname === '/precache.json') return Promise.resolve(Response.json({ version: 1, stamp: SHELL.stamp, assets: FILES }));
        // What an older build could have left there. It must never come back with a gate.
        const headers = { [POLICY_HEADER]: 'connect-src https://old.example' };
        return Promise.resolve(new Response(pathname === GATE_PATH ? 'gate()' : pathname, { headers }));
      },
    });
    await worker.fire('install');
    await worker.fire('activate');
    worker.asked.length = 0;
    isOnline = false;
    return worker;
  }

  it('writes the same policies as the server', async () => {
    const worker = await offline();
    await checkAll(async (address) => read(await worker.ask(address, address.startsWith('/door') ? navigate : undefined)));
    assert.deepEqual(worker.asked, [], 'a target would be in the address of a request');
  });

  it('keeps no answer that has a target in its address', async () => {
    const worker = await offline();
    await worker.ask(gateAt('https://ai.example.org'));
    await worker.ask(doorAt('http://nas:11434'), navigate);
    const kept = [...worker.caches.byName.values()].flatMap((cache) => Array.from(cache.held.keys()));
    assert.ok(kept.some((address) => address.endsWith(GATE_PATH)));
    assert.deepEqual(kept.filter((address) => /[?]|door$/u.test(address)), []);
  });

  it('gives an answer that no cache may keep', async () => {
    const worker = await offline();
    assert.equal((await worker.ask(gateAt('openai')))?.headers.get('cache-control'), 'no-store');
  });

  it('never answers, keeps or repeats what a gate sends to a model', async () => {
    const worker = await offline();
    const headers = new Headers({ Authorization: 'Bearer planted-key' });
    const keptBefore = [...worker.caches.byName].map(([name, { held }]) => [name, held.size]);
    const addresses = [...GATES, ...DOORS].flatMap(([, sources]) => sources.split(' ')).map((origin) => `${origin}/v1/chat/completions`);
    for (const address of addresses) {
      for (const method of ['POST', 'GET', 'OPTIONS']) assert.equal(await worker.ask(address, { method, headers, mode: 'cors' }), null, address);
    }
    assert.deepEqual(worker.asked, []);
    assert.deepEqual([...worker.caches.byName].map(([name, { held }]) => [name, held.size]), keptBefore);
  });
});

describe('the built files', () => {
  it('are known by their names', () => {
    for (const path of [GATE_PATH, '/srv/build/client/assets/gate.worker-B5BTD3w6.js']) assert.match(path, GATE_FILE);
    for (const path of ['/assets/delegate.worker-1.js', '/assets/gate-client-1.js', '/assets/gate.worker-1.js.map']) assert.doesNotMatch(path, GATE_FILE);
  });

  it('have exactly one gate, and the door runs it', () => {
    assert.equal(gateFileOf(FILES), GATE_PATH);
    assert.ok(DOOR.includes(`src="${GATE_PATH}"`));
    assert.throws(() => gateFileOf(['/assets/entry-1.js']), /no file/);
    assert.throws(() => gateFileOf([...FILES, '/assets/gate.worker-2.js']), /more than one/);
  });
});
