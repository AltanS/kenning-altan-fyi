/** The sign-in at OpenRouter: what leaves with the learner, and what may come back with them. */
import { createHash } from 'node:crypto';
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { createSignInReturn, exchangeCode, readSignIn, startSignIn } from '#app/lib/ai/model/sign-in';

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

async function started(back = '/practice/own/new') {
  const storage = tabStorage();
  const address = new URL(await startSignIn({ connectionId: 'connection-one', origin: 'https://kenning.test', stay: true, back, draft: 'the wish', storage }));
  const replaced: string[] = [];
  const from = (query: string) => ({ address: `https://kenning.test/settings/connect?${query}`, replace: (path: string) => void replaced.push(path), storage });
  return { storage, address, replaced, from };
}

describe('the sign-in with PKCE', () => {
  it('asks for a limit, an end and S256', async () => {
    const { address, from } = await started();
    const sent = address.searchParams;
    assert.equal(`${address.origin}${address.pathname}`, 'https://openrouter.ai/auth');
    assert.deepEqual([sent.get('limit'), sent.get('expiration'), sent.get('code_challenge_method')], ['5', '30-days', 'S256']);
    assert.equal(sent.get('callback_url'), 'https://kenning.test/settings/connect');
    const { answer } = readSignIn(from(`code=abc&state=${sent.get('state')}`));
    assert.equal(sent.get('code_challenge'), createHash('sha256').update(answer?.verifier ?? '').digest('base64url'));
  });

  it('sends nothing that names this app or what the learner typed', async () => {
    const { address } = await started();
    const said = [...address.searchParams].filter(([name]) => name !== 'callback_url').map(([, value]) => value);
    assert.doesNotMatch(said.join(' '), /kenning|wish|connection-one/iu);
  });

  it('takes the code out of the address at once and forgets the verifier', async () => {
    const { address, from, replaced, storage } = await started();
    const { answer } = readSignIn(from(`code=abc&state=${address.searchParams.get('state')}`));
    assert.deepEqual([answer?.code, answer?.connectionId], ['abc', 'connection-one']);
    assert.deepEqual(replaced, ['/settings/connect']);
    assert.equal(storage.length, 0);
  });

  it('refuses an answer to another question', async () => {
    const { from } = await started();
    assert.equal(readSignIn(from('code=abc&state=other')).answer, null);
  });

  it('refuses an answer when this tab has asked nothing', () => {
    const from = { address: 'https://kenning.test/settings/connect?code=abc', replace: () => {}, storage: tabStorage() };
    assert.deepEqual(readSignIn(from), { answer: null, back: '/', stay: false, draft: null });
  });

  it('brings back the wish, the way back and "stay", also after a no', async () => {
    const { from } = await started();
    assert.deepEqual(readSignIn(from('')), { answer: null, back: '/practice/own/new', stay: true, draft: 'the wish' });
  });

  it('never comes back to another site', async () => {
    for (const back of ['//evil.test/x', '/\\evil.test', 'https://evil.test']) {
      assert.equal(readSignIn((await started(back)).from('')).back, '/', back);
    }
  });
});

describe('the return of a page', () => {
  it('hands the code on once, whatever runs twice', async () => {
    const { address, from } = await started();
    const back = createSignInReturn();
    const here = from(`code=abc&state=${address.searchParams.get('state')}`);
    back.take(here);
    back.take(here);
    const handed: string[] = [];
    for (let times = 0; times < 2; times += 1) back.finish(({ code }, { stay }) => handed.push(`${code} ${stay}`));
    assert.deepEqual(handed, ['abc true']);
    assert.equal(back.read()?.back, '/practice/own/new');
  });

  it('is nothing on every other address, and leaves it alone', () => {
    const back = createSignInReturn();
    back.take({ address: 'https://kenning.test/practice?code=abc', replace: () => assert.fail('not our address'), storage: tabStorage() });
    assert.equal(back.read(), null);
  });
});

describe('the exchange', () => {
  const INPUT = { code: 'code-1', verifier: 'verifier-1' };

  it('gives no key and no error when the provider refuses, answers nonsense or is not there', async () => {
    const answers = [
      () => Promise.resolve(new Response('{"error":"code-1"}', { status: 400 })),
      () => Promise.resolve(new Response('<html>')),
      () => Promise.resolve(Response.json({ key: '' })),
      () => Promise.reject(new TypeError('Failed to fetch')),
    ];
    for (const send of answers) assert.equal(await exchangeCode(send, INPUT), null);
  });
});
