import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { describe, it } from 'node:test';

import { finishConnect, startConnect } from '#app/lib/own-course/connect';
import { MAKER_POLICY } from '#app/lib/ai/model/gate-rpc';
import { assetPolicy, WORKER_POLICY } from '#app/lib/shell/policy';

function tabStorage(): Storage {
  const values = new Map<string, string>();
  return {
    get length() {
      return values.size;
    },
    clear: () => values.clear(),
    key: () => null,
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => void values.set(key, value),
    removeItem: (key) => void values.delete(key),
  };
}

async function started() {
  const storage = tabStorage();
  const address = new URL(await startConnect({ origin: 'https://kenning.test', stay: true, back: '/practice/own/new', draft: 'the wish', storage }));
  const replaced: string[] = [];
  const comeBack = (query: string) =>
    finishConnect({ address: `https://kenning.test/settings/connect?${query}`, replace: (path) => replaced.push(path), storage });
  return { storage, address, replaced, comeBack };
}

describe('the sign-in with PKCE', () => {
  it('asks for a limit, an end and S256', async () => {
    const { address, comeBack } = await started();
    const sent = address.searchParams;

    assert.deepEqual([sent.get('limit'), sent.get('expiration'), sent.get('code_challenge_method')], ['5', '30-days', 'S256']);
    const back = comeBack(`code=abc&state=${sent.get('state')}`);
    assert.equal(sent.get('code_challenge'), createHash('sha256').update(back.answer?.verifier ?? '').digest('base64url'));
  });

  it('takes the code out of the address at once and forgets the verifier', async () => {
    const { address, comeBack, replaced, storage } = await started();

    comeBack(`code=abc&state=${address.searchParams.get('state')}`);

    assert.deepEqual(replaced, ['/settings/connect']);
    assert.equal(storage.length, 0);
  });

  it('refuses an answer to another question', async () => {
    const { comeBack } = await started();

    assert.equal(comeBack('code=abc&state=other').answer, null);
  });

  it('brings back the wish, the way back and "stay", also after a no', async () => {
    const { comeBack } = await started();

    assert.deepEqual(comeBack(''), { answer: null, back: '/practice/own/new', stay: true, draft: 'the wish' });
  });

  it('never comes back to another site', async () => {
    const storage = tabStorage();
    await startConnect({ origin: 'https://kenning.test', stay: false, back: '//evil.test/x', storage });

    assert.equal(finishConnect({ address: 'https://kenning.test/settings/connect', replace: () => {}, storage }).back, '/');
  });
});

describe('the policy of the built files', () => {
  it('gives the maker, and no other file, no network at all', () => {
    assert.equal(assetPolicy('/x/build/client/assets/own-course-maker.worker-Ab_1-x.js'), MAKER_POLICY);
    for (const other of ['packs.worker-abc.js', 'my-own-course-maker.worker-abc.js', 'own-course-maker-abc.js']) {
      assert.equal(assetPolicy(`/x/assets/${other}`), WORKER_POLICY);
    }
    assert.equal(MAKER_POLICY, "default-src 'none'; script-src 'self'");
    assert.match(WORKER_POLICY, /connect-src 'self'/u);
  });
});
