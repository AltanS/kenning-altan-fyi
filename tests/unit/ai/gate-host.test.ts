/** What a gate does with a key, and what it answers when something goes wrong. */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import type { KeyCheck } from '#app/lib/ai/model/port';
import { answered, fakeAdapter, GOOD_CHECK, memoryKeys, OPEN, openHost, unanswered } from './gate-fakes';

const refuse = (): Promise<KeyCheck> => Promise.resolve({ ok: false, problem: 'key-rejected' });

describe('a key', () => {
  it('is used at once, and kept only after the provider has taken it', async () => {
    const { held, store } = memoryKeys();
    const adapter = fakeAdapter();
    const gate = openHost({ keysIn: () => store, makeAdapter: adapter.makeAdapter });
    gate.run({ type: 'key', key: ' sk-1 ', stay: true });
    assert.deepEqual(await gate.state(), { hasKey: true, isKept: false, account: null, problem: null });
    assert.equal(held.size, 0, 'nobody knows yet if it is a key');

    assert.deepEqual(await gate.check(), GOOD_CHECK);
    assert.deepEqual(await gate.state(), { hasKey: true, isKept: true, account: GOOD_CHECK.ok ? GOOD_CHECK.account : null, problem: null });
    assert.deepEqual([...held], [['c1', 'sk-1']]);
    assert.deepEqual(adapter.keys, ['sk-1']);
  });

  it('that the provider refuses is gone, in memory and on the device', async () => {
    const { held, store } = memoryKeys({ c1: 'sk-old' });
    const gate = openHost({ keysIn: () => store, makeAdapter: fakeAdapter({ check: refuse }).makeAdapter });
    assert.deepEqual(await gate.check(), { ok: false, problem: 'key-rejected' });
    assert.deepEqual(await gate.state(), { hasKey: false, isKept: false, account: null, problem: 'key-rejected' });
    assert.equal(held.size, 0);
    assert.deepEqual(await gate.check(), { ok: false, problem: 'needs-key' });
  });

  it('that the provider ends in the middle of a question goes the same way', async () => {
    const { held, store } = memoryKeys({ c1: 'sk-old' });
    const gate = openHost({ keysIn: () => store, makeAdapter: fakeAdapter({ ask: () => Promise.resolve(unanswered('key-rejected')) }).makeAdapter });
    assert.deepEqual(await gate.ask().answer, unanswered('key-rejected'));
    assert.equal(held.size, 0);
  });

  it('stays when the late refusal belongs to the key before it', async () => {
    const provider = new EventTarget();
    const refusal = new Promise<KeyCheck>((resolve) => provider.addEventListener('refuse', () => resolve(refuse())));
    const { held, store } = memoryKeys({ c1: 'sk-old' });
    const gate = openHost({
      keysIn: () => store,
      makeAdapter: ({ readKey }) => ({
        check: () => (readKey() === 'sk-old' ? refusal : Promise.resolve(GOOD_CHECK)),
        ask: () => Promise.resolve(answered('')),
      }),
    });
    const late = gate.check();
    await gate.state();
    gate.run({ type: 'key', key: 'sk-new', stay: true });
    await gate.check();
    provider.dispatchEvent(new Event('refuse'));
    await late;
    assert.deepEqual([(await gate.state()).hasKey, held.get('c1')], [true, 'sk-new']);
  });

  it('is not written to the device without "Stay connected", and goes from it when the switch goes off', async () => {
    const { held, store } = memoryKeys();
    const gate = openHost({ keysIn: () => store });
    gate.run({ type: 'key', key: 'sk-1', stay: false });
    await gate.check();
    assert.deepEqual([(await gate.state()).isKept, held.size], [false, 0]);

    gate.run({ type: 'stay', stay: true });
    assert.deepEqual([(await gate.state()).isKept, held.size], [true, 1]);

    gate.run({ type: 'stay', stay: false });
    assert.deepEqual([(await gate.state()).isKept, held.size], [false, 0]);
    assert.deepEqual(await gate.check(), GOOD_CHECK, 'it still works in this tab');
  });

  it('is called "not kept" when the device did not take it', async () => {
    const { store } = memoryKeys();
    const lost = openHost({ keysIn: () => ({ ...store, write: () => Promise.resolve() }) });
    lost.run({ type: 'key', key: 'sk-1', stay: true });
    await lost.check();
    assert.deepEqual([(await lost.state()).hasKey, (await lost.state()).isKept], [true, false]);

    const erased = openHost({ keysIn: () => ({ ...store, write: () => Promise.reject(new Error('sk-1')) }) });
    erased.run({ type: 'key', key: 'sk-1', stay: true });
    assert.deepEqual(await erased.check(), GOOD_CHECK);
    assert.deepEqual([(await erased.state()).hasKey, (await erased.state()).isKept], [true, false]);
  });

  it('comes from the device in the next tab', async () => {
    const adapter = fakeAdapter();
    const gate = openHost({ keysIn: () => memoryKeys({ c1: 'sk-kept' }).store, makeAdapter: adapter.makeAdapter });
    assert.deepEqual(await gate.state(), { hasKey: true, isKept: true, account: null, problem: null });
    await gate.ask().answer;
    assert.deepEqual(adapter.keys, ['sk-kept']);
  });

  it('comes from OpenRouter for the code of the sign-in', async () => {
    const sent: { url: string; body: string }[] = [];
    const adapter = fakeAdapter();
    const gate = openHost({
      makeAdapter: adapter.makeAdapter,
      send: async (input, init) => {
        sent.push({ url: String(input), body: String(init?.body) });
        assert.deepEqual([init?.referrerPolicy, init?.credentials, init?.cache, init?.redirect], ['no-referrer', 'omit', 'no-store', 'error']);
        return Response.json({ key: 'sk-from-code' });
      },
    });
    gate.run({ type: 'exchange', code: 'code-1', verifier: 'verifier-1', stay: false });
    await gate.check();
    assert.deepEqual(sent, [
      { url: 'https://openrouter.ai/api/v1/auth/keys', body: JSON.stringify({ code: 'code-1', code_verifier: 'verifier-1', code_challenge_method: 'S256' }) },
    ]);
    assert.deepEqual(adapter.keys, ['sk-from-code']);
  });

  it('is missing when OpenRouter does not know the code', async () => {
    const gate = openHost({ send: () => Promise.resolve(new Response('no', { status: 403 })) });
    gate.run({ type: 'exchange', code: 'code-1', verifier: 'verifier-1', stay: true });
    assert.deepEqual(await gate.state(), { hasKey: false, isKept: false, account: null, problem: 'failed' });
  });
});

describe('a question', () => {
  it('needs no key on this computer, and says so when the server there wants one', async () => {
    const local = { ...OPEN, provider: 'ollama', baseUrl: 'http://localhost:11434/v1' } as const;
    assert.deepEqual(await openHost({}, local).ask().answer, answered('Guten Tag'));
    const strict = openHost({ makeAdapter: fakeAdapter({ check: refuse }).makeAdapter }, local);
    assert.deepEqual(await strict.check(), { ok: false, problem: 'needs-key' });
  });

  it('streams only when the page listens', async () => {
    const streaming = fakeAdapter({
      ask: async ({ request: { onDelta } }) => {
        onDelta?.('Guten ');
        onDelta?.('Tag');
        return answered('Guten Tag');
      },
    });
    const gate = openHost({ keysIn: () => memoryKeys({ c1: 'sk' }).store, makeAdapter: streaming.makeAdapter });
    const heard = gate.ask({ stream: true });
    await heard.answer;
    await gate.ask({ stream: false }).answer;
    assert.deepEqual(gate.events.filter(({ type }) => type === 'delta'), [
      { type: 'delta', id: heard.id, text: 'Guten ' },
      { type: 'delta', id: heard.id, text: 'Tag' },
    ]);
  });

  it('can be stopped, also before it has left', async () => {
    const stoppable = fakeAdapter({
      ask: ({ request: { signal } }) =>
        new Promise((resolve) => {
          const stop = (): void => resolve(unanswered('stopped'));
          if (signal?.aborted) stop();
          signal?.addEventListener('abort', stop);
        }),
    });
    const gate = openHost({ keysIn: () => memoryKeys({ c1: 'sk' }).store, makeAdapter: stoppable.makeAdapter });
    const early = gate.ask();
    gate.run({ type: 'abort', id: early.id });
    assert.deepEqual(await early.answer, unanswered('stopped'));
    const running = gate.ask();
    await gate.state();
    gate.run({ type: 'abort', id: running.id });
    assert.deepEqual(await running.answer, unanswered('stopped'));
  });

  it('without any answer gets the reason that the browser can give', async () => {
    const silent = fakeAdapter({
      check: () => Promise.resolve({ ok: false, problem: 'unreachable' }),
      ask: () => Promise.resolve({ ...unanswered('unreachable'), mayHaveRun: true }),
    });
    const gate = openHost({ keysIn: () => memoryKeys({ c1: 'sk' }).store, makeAdapter: silent.makeAdapter, whyNoAnswer: () => Promise.resolve('permission-denied') });
    assert.deepEqual(await gate.check(), { ok: false, problem: 'permission-denied' });
    assert.deepEqual(await gate.ask().answer, { ...unanswered('permission-denied'), mayHaveRun: true });
    assert.equal((await gate.state()).hasKey, true, 'the key is not to blame');
  });

  it('never says "permission-needed", because the same tap is right when the server is off', async () => {
    const gate = openHost({ makeAdapter: fakeAdapter({ ask: () => Promise.resolve(unanswered('permission-needed')) }).makeAdapter });
    assert.deepEqual(await gate.ask().answer, unanswered('unreachable'));
  });

  it('that breaks the adapter counts as one that may have run', async () => {
    const broken = fakeAdapter({ ask: () => Promise.reject(new Error('sk')) });
    const gate = openHost({ keysIn: () => memoryKeys({ c1: 'sk' }).store, makeAdapter: broken.makeAdapter });
    assert.deepEqual(await gate.ask().answer, { ...unanswered('failed'), mayHaveRun: true });
  });
});

describe('a door', () => {
  const home = { ...OPEN, provider: 'custom', baseUrl: 'http://nas:11434/v1' } as const;

  it('checks and asks without a key', async () => {
    const adapter = fakeAdapter();
    const door = openHost({ keysIn: null, makeAdapter: adapter.makeAdapter }, home);
    assert.deepEqual([await door.check(), await door.ask().answer], [GOOD_CHECK, answered('Guten Tag')]);
    assert.deepEqual(adapter.keys, [null, null]);
  });

  it('takes none', () => {
    const door = openHost({ keysIn: null }, home);
    for (const command of [{ type: 'key', key: 'sk', stay: true }, { type: 'exchange', code: 'c', verifier: 'v', stay: true }, { type: 'stay', stay: true }, { type: 'forget' }] as const) {
      assert.throws(() => door.run(command), /takes no key/);
    }
  });
});
