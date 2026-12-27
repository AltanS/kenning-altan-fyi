import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { AskRequest } from '#app/lib/ai/model/port';
import { MODEL_CLASSES, rowOf } from '#app/lib/ai/tutor/ask-table';
import { createFakeModelPort, FAKE_MODELS } from '../../support/fake-model-port';

const QUESTION: AskRequest = { purpose: 'tutor:ask-word', system: 'You help.', messages: [{ role: 'user', content: 'What is a Haus?' }], maxTokens: 50, thinking: 'off' };
const { small, middle, capable } = FAKE_MODELS;

describe('the fake port', () => {
  it('has one model for each class of the ask table', () => {
    for (const cls of MODEL_CLASSES) {
      const { ref, connection } = FAKE_MODELS[cls];
      assert.equal(rowOf(ref.model, connection.place).cls, cls);
    }
  });

  it('answers in turn, keeps the questions, and throws at one too many', async () => {
    const port = createFakeModelPort([{ text: 'A house.' }, { problem: 'rate-limited', retryAfterMs: 2000 }]);
    const first = await port.ask(middle.ref, QUESTION);
    assert.deepEqual([first.ok && first.text, first.usage.usdFrom], ['A house.', 'computed']);
    const second = await port.ask(capable.ref, { ...QUESTION, purpose: 'plan' });
    assert.deepEqual(second.ok ? null : [second.problem, second.retryAfterMs, second.mayHaveRun], ['rate-limited', 2000, false]);
    assert.deepEqual(
      port.asked.map(({ cls, request }) => [cls, request.purpose]),
      [
        ['middle', 'tutor:ask-word'],
        ['capable', 'plan'],
      ],
    );
    await assert.rejects(port.ask(small.ref, QUESTION), /no answer for question 3/);
  });

  it('streams, and a broken stream ends in its problem', async () => {
    const port = createFakeModelPort(({ cls }) => (cls === 'small' ? { problem: 'device-failed', after: ['A '], mayHaveRun: true } : { text: 'A house, a home.' }));
    const parts: string[] = [];
    const onDelta = (text: string): void => {
      parts.push(text);
    };
    await port.ask(middle.ref, { ...QUESTION, onDelta });
    assert.deepEqual(parts.splice(0), ['A ', 'house, ', 'a ', 'home.']);
    const broken = await port.ask(small.ref, { ...QUESTION, onDelta });
    assert.deepEqual([broken.ok, parts], [false, ['A ']]);
  });

  it('stops for its caller, also while the answer is still to come', async () => {
    const stop = new AbortController();
    const port = createFakeModelPort(() => new Promise(() => {}));
    const asking = port.ask(small.ref, { ...QUESTION, signal: stop.signal });
    stop.abort();
    const result = await asking;
    assert.equal(result.ok ? null : result.problem, 'stopped');
  });

  it('knows no other model', async () => {
    const port = createFakeModelPort([]);
    const ref = { connectionId: 'gone', model: 'x' };
    const result = await port.ask(ref, QUESTION);
    assert.equal(result.ok ? null : result.problem, 'not-connected');
    assert.deepEqual([await port.info(ref), port.asked.length], [null, 0]);
  });
});
