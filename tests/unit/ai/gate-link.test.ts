/** The page's side: every call gets an answer, also when the gate is gone. */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { setTimeout as pause } from 'node:timers/promises';

import { linkGate, type GatedConnection } from '#app/lib/ai/model/gate-link';
import type { GateHostPorts } from '#app/lib/ai/model/gate-host';
import type { AskResult } from '#app/lib/ai/model/port';
import { answered, ASK, channelTo, fakeAdapter, GOOD_CHECK, infoOf, memoryKeys, unanswered } from './gate-fakes';

const CONNECTION: GatedConnection = { id: 'c1', provider: 'openrouter', baseUrl: 'https://openrouter.ai/api/v1', target: 'openrouter' };
const { stream: _stream, ...REQUEST } = ASK;

function link(ports: Partial<GateHostPorts> = {}) {
  const { openChannel, channels } = channelTo(ports);
  return { gate: linkGate({ connection: CONNECTION, database: 'db', openChannel }), channels };
}

/** Never answers, until it is stopped. */
const waiting = fakeAdapter({
  ask: ({ request: { signal } }) => new Promise<AskResult>((resolve) => signal?.addEventListener('abort', () => resolve(unanswered('stopped')))),
});

describe('the link to a gate', () => {
  it('starts no gate before somebody needs one, and then only one', async () => {
    const { gate, channels } = link();
    assert.deepEqual([gate.state(), channels.length], [null, 0]);
    assert.deepEqual(await gate.giveKey('sk-1', { stay: false }), GOOD_CHECK);
    assert.deepEqual(await gate.ask(infoOf('m'), REQUEST), answered('Guten Tag'));
    assert.equal(channels.length, 1);
    assert.equal(gate.state()?.hasKey, true);
  });

  it('gives each answer to the one who asked, and streams to it', async () => {
    const echo = fakeAdapter({
      ask: async ({ info: { id }, request: { onDelta } }) => {
        await pause(id === 'slow' ? 10 : 1);
        onDelta?.(id);
        return answered(id);
      },
    });
    const { gate } = link({ keysIn: () => memoryKeys({ c1: 'sk' }).store, makeAdapter: echo.makeAdapter });
    const heard: string[] = [];
    const answers = await Promise.all([gate.ask(infoOf('slow'), { ...REQUEST, onDelta: (text) => heard.push(text) }), gate.ask(infoOf('quick'), REQUEST)]);
    assert.deepEqual(answers, [answered('slow'), answered('quick')]);
    assert.deepEqual(heard, ['slow']);
  });

  it('stops a question with the signal of the caller', async () => {
    const { gate } = link({ keysIn: () => memoryKeys({ c1: 'sk' }).store, makeAdapter: waiting.makeAdapter });
    const controller = new AbortController();
    const answer = gate.ask(infoOf('m'), { ...REQUEST, signal: controller.signal });
    await pause(5);
    controller.abort();
    assert.deepEqual(await answer, unanswered('stopped'));
    assert.deepEqual(await gate.ask(infoOf('m'), { ...REQUEST, signal: controller.signal }), unanswered('stopped'));
  });

  it('answers whoever waits when the gate breaks, and starts a new one for the next call', async () => {
    const { gate, channels } = link({ keysIn: () => memoryKeys({ c1: 'sk' }).store, makeAdapter: waiting.makeAdapter });
    const answer = gate.ask(infoOf('m'), REQUEST);
    await pause(5);
    channels[0]?.break();
    assert.deepEqual(await answer, { ...unanswered('failed'), mayHaveRun: true });
    assert.deepEqual([gate.state(), channels[0]?.isStopped()], [null, true]);
    assert.deepEqual(await gate.check(), GOOD_CHECK);
    assert.equal(channels.length, 2);
  });

  it('has forgotten the key when "forget" is over', async () => {
    const { held, store } = memoryKeys({ c1: 'sk' });
    const { gate } = link({ keysIn: () => store });
    await gate.forget();
    assert.deepEqual([held.size, gate.state()?.hasKey], [0, false]);
  });

  it('says it when the key could not be deleted', async () => {
    const { store } = memoryKeys({ c1: 'sk' });
    const { gate } = link({ keysIn: () => ({ ...store, forget: () => Promise.reject(new Error('blocked')) }) });
    await assert.rejects(gate.forget(), /may still be on this device/);
  });

  it('tells the screens about every change', async () => {
    const { gate } = link();
    const seen: (boolean | undefined)[] = [];
    const leave = gate.subscribe(() => seen.push(gate.state()?.hasKey));
    await gate.giveKey('sk-1', { stay: false });
    leave();
    await gate.forget();
    assert.deepEqual(seen, [false, true, true]);
  });
});
