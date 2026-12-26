/**
 * A language pick is remembered in BOTH copies: the cookie that the server reads,
 * and the store of the device that survives the tab.
 *
 * `persistLanguagePair` is driven for real against a `createPrimaryStore()` and a
 * stand-in `document`, so the two writes are exercised rather than mocked.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { LANGUAGE_PAIR_COOKIE, parseLanguagePairCookie } from '#app/lib/dictionary/language-pair';
import { createPrimaryStore, getLanguagePair, persistLanguagePair } from '#app/lib/local-store';

/**
 * Run `body` with a stand-in `document` whose only member is `cookie`, and hand
 * back whatever was last written to it.
 *
 * `writeLanguagePairCookie` guards on `globalThis.document === undefined` and
 * assigns a `Set-Cookie` style string, so a plain property is the whole browser
 * behaviour this function depends on. `defineProperty` is what installs it
 * without a type assertion, and the descriptor is removed again so one case
 * cannot see another's cookie.
 */
async function withDocument(body: () => Promise<void>): Promise<string> {
  Object.defineProperty(globalThis, 'document', { value: { cookie: '' }, configurable: true });
  try {
    await body();
    return globalThis.document.cookie;
  } finally {
    Reflect.deleteProperty(globalThis, 'document');
  }
}

describe('persistLanguagePair writes both copies', () => {
  it('writes the cookie the server reads', async () => {
    const store = createPrimaryStore();
    const raw = await withDocument(async () => {
      await persistLanguagePair({ source: 'detect', target: 'es' }, { store });
    });

    assert.equal(raw.startsWith(`${LANGUAGE_PAIR_COOKIE}=detect:es;`), true, `the cookie was written as: ${raw}`);
    // Parsed rather than string-matched, so this case pins the pair the server
    // will actually read back rather than one particular serialisation of it.
    assert.deepEqual(parseLanguagePairCookie(raw.split(';')[0] ?? ''), { source: 'detect', target: 'es' });
  });

  it('writes the device store, which is the copy that survives the tab', async () => {
    const store = createPrimaryStore();
    await withDocument(async () => {
      await persistLanguagePair({ source: 'tr', target: 'de' }, { store });
    });

    assert.deepEqual(await getLanguagePair({ store }), { source: 'tr', target: 'de' });
  });

  it('never rejects when the store cannot be opened, so a caller can fire and forget', async () => {
    // No `{ store }`, so the browser singleton is resolved and `persist.ts`'s
    // `assertBrowserWithIndexedDb` throws: exactly what a private window with
    // IndexedDB revoked does, and the failure this swallow exists for. The
    // cookie is written first and unconditionally, so the reader keeps the
    // preference for the next request even when the durable copy is gone.
    const raw = await withDocument(async () => {
      await persistLanguagePair({ source: 'en', target: 'de' });
    });

    assert.equal(raw.startsWith(`${LANGUAGE_PAIR_COOKIE}=en:de;`), true, `the cookie was written as: ${raw}`);
  });
});
