/** What the client makes of each answer: every row of the table in app/lib/sync/wire.ts. */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { createSyncHttp } from '#app/lib/sync/client/http';
import { isSyncFailed } from '#app/lib/sync/client/sync-failed';
import { EXPECTED_USER_HEADER, SYNC_HEADER, SYNC_PATHS, type SyncFailure } from '#app/lib/sync/wire';
import { json } from './fake-server';

function httpWith(fetch: typeof globalThis.fetch) {
  return createSyncHttp({ userId: 4, signal: new AbortController().signal, fetch });
}

async function failureOf(answer: () => Response) {
  try {
    await httpWith(async () => answer()).push({ deviceId: 'd', epoch: null, rows: [] });
  } catch (cause) {
    assert.ok(isSyncFailed(cause), String(cause));
    return cause;
  }
  assert.fail('the client took it as done');
}

const page = '<!doctype html><title>Sign in</title>';
const html = { 'Content-Type': 'text/html' };

const TABLE: { name: string; answer: () => Response; failure: SyncFailure }[] = [
  { name: '500', answer: () => json({ error: 'boom' }, 500), failure: 'retry-later' },
  { name: '502 of the proxy', answer: () => new Response('Bad Gateway', { status: 502 }), failure: 'retry-later' },
  { name: '503', answer: () => new Response('', { status: 503 }), failure: 'retry-later' },
  { name: '504', answer: () => new Response('', { status: 504 }), failure: 'retry-later' },
  { name: '401', answer: () => json({ error: 'unauthorized' }, 401), failure: 'expired' },
  { name: '412', answer: () => json({ error: 'account-mismatch' }, 412), failure: 'other-account' },
  { name: '409', answer: () => json({ error: 'epoch-changed', epoch: null }, 409), failure: 'epoch-changed' },
  { name: '413 of a full account', answer: () => json({ error: 'account-full' }, 413), failure: 'account-full' },
  { name: '413 of a large body', answer: () => json({ error: 'body-too-large' }, 413), failure: 'body-too-large' },
  { name: '426', answer: () => json({ error: 'client-too-old' }, 426), failure: 'client-too-old' },
  { name: '404', answer: () => json({ error: 'not found' }, 404), failure: 'server-too-old' },
  { name: '405', answer: () => json({ error: 'method' }, 405), failure: 'server-too-old' },
  { name: 'a page instead of JSON', answer: () => new Response(page, { status: 200, headers: html }), failure: 'server-too-old' },
  { name: 'JSON without the sync header', answer: () => Response.json({ epoch: 'e', before: 0, after: 0, rejected: [] }), failure: 'server-too-old' },
  { name: '401 without the sync header', answer: () => Response.json({}, { status: 401 }), failure: 'server-too-old' },
  { name: '429', answer: () => json({ error: 'too-fast' }, 429), failure: 'too-fast' },
  { name: '400', answer: () => json({ error: 'invalid' }, 400), failure: 'client-bug' },
  { name: 'an answer in another shape', answer: () => json({ epoch: 'e' }), failure: 'client-bug' },
];

describe('the client reads an answer', () => {
  for (const { name, answer, failure } of TABLE) {
    it(`${name} is '${failure}'`, async () => {
      assert.equal((await failureOf(answer)).failure, failure);
    });
  }

  it('a redirect to the sign-in page is an ended session', async () => {
    const redirect = Object.defineProperty(new Response(null), 'type', { value: 'opaqueredirect' });
    assert.equal((await failureOf(() => redirect)).failure, 'expired');
  });

  it('no network is a reason to try later, and so is an answer that breaks off', async () => {
    const offline = httpWith(() => Promise.reject(new TypeError('Failed to fetch')));
    await assert.rejects(offline.carryOver(), { failure: 'retry-later' });
    const broken = new ReadableStream({ start: (controller) => controller.error(new TypeError('network')) });
    const half = httpWith(async () => new Response(broken, { headers: { 'Content-Type': 'application/json', [SYNC_HEADER]: '2' } }));
    await assert.rejects(half.carryOver(), { failure: 'retry-later' });
  });

  it('passes on how long to wait', async () => {
    const { waitMs } = await failureOf(() => json({ error: 'too-fast' }, 429, { 'Retry-After': '17' }));
    assert.equal(waitMs, 17_000);
    assert.equal((await failureOf(() => json({}, 429))).waitMs, null);
    assert.equal((await failureOf(() => json({}, 429, { 'Retry-After': 'Sat, 26 Dec 2026 12:00:00 GMT' }))).waitMs, null);
  });
});

describe('the client asks', () => {
  it('names its version and the account whose rows it holds, follows no redirect and caches nothing', async () => {
    const requests: { url: string; init: RequestInit | undefined }[] = [];
    const http = httpWith(async (input, init) => {
      requests.push({ url: String(input), init });
      return json({ epoch: 'e 1', rows: [], cursor: 0, more: false, blobVersion: 0 });
    });
    await http.pull({ since: 0, epoch: null });
    await http.pull({ since: 7, epoch: 'e 1' });
    assert.deepEqual(requests.map((request) => request.url), [
      `${SYNC_PATHS.pull}?since=0&epoch=&limit=500`,
      `${SYNC_PATHS.pull}?since=7&epoch=e+1&limit=500`,
    ]);
    const init = requests[0]?.init;
    const headers = new Headers(init?.headers);
    assert.deepEqual([headers.get(SYNC_HEADER), headers.get(EXPECTED_USER_HEADER)], ['2', '4']);
    assert.deepEqual([init?.redirect, init?.cache, init?.credentials], ['manual', 'no-store', 'same-origin']);
  });

  it('has no old document when the account has none', async () => {
    assert.equal(await httpWith(async () => new Response(null, { status: 404 })).oldDocument(), null);
  });
});
