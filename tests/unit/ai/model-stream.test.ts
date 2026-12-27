/** The reader of a stream, the filter for thinking inside the text, and the rules of waiting. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { askPatiently, createSlots, sleep } from '#app/lib/ai/model/backoff';
import { BACKOFF, NO_USAGE, type AiProblem, type AskResult } from '#app/lib/ai/model/port';
import { readEvents, type StreamEvent } from '#app/lib/ai/model/sse';
import { createThoughtFilter, withoutThoughts } from '#app/lib/ai/model/thoughts';

const encoder = new TextEncoder();

function bodyOf(chunks: readonly Uint8Array[]): ReadableStream<Uint8Array> {
  return new ReadableStream({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(chunk);
      controller.close();
    },
  });
}

async function eventsOf(chunks: readonly Uint8Array[]): Promise<StreamEvent[]> {
  const events: StreamEvent[] = [];
  for await (const event of readEvents(bodyOf(chunks))) events.push(event);
  return events;
}

/** The same bytes, cut after every one of them. */
const byteByByte = (text: string): Uint8Array[] => [...encoder.encode(text)].map((byte) => Uint8Array.of(byte));

const shownOf = (pieces: readonly string[]): string => {
  const filter = createThoughtFilter();
  return pieces.map((piece) => filter.push(piece)).join('') + filter.end();
};

const failing = (problem: AiProblem, mayHaveRun = false): AskResult => ({ ok: false, problem, usage: NO_USAGE, retryAfterMs: null, mayHaveRun });

async function triesFor(result: AskResult, { canRepeat = true }: { canRepeat?: boolean } = {}) {
  const waits: number[] = [];
  let tries = 0;
  const last = await askPatiently({
    policy: BACKOFF.cloud,
    ask: () => {
      tries += 1;
      return Promise.resolve(result);
    },
    canRepeat: () => canRepeat,
    sleep: (ms) => {
      waits.push(ms);
      return Promise.resolve();
    },
    random: () => 0.5,
    signal: undefined,
  });
  return { tries, waits, retryAfterMs: last.ok ? null : last.retryAfterMs };
}

describe('a stream', () => {
  const TEXT = ': waiting\r\n\r\nevent: delta\r\ndata: {"a":"Grüße 🌧"}\r\n\r\ndata:{"b":1}\n\ndata: [DONE]';
  const EVENTS = [
    { name: 'delta', data: '{"a":"Grüße 🌧"}' },
    { name: null, data: '{"b":1}' },
    { name: null, data: '[DONE]' },
  ];

  it('is read the same however the bytes are cut', async () => {
    assert.deepEqual(await eventsOf([encoder.encode(TEXT)]), EVENTS);
    assert.deepEqual(await eventsOf(byteByByte(TEXT)), EVENTS);
  });

  it('is ended by whoever stops listening', async () => {
    let isCancelled = false;
    const body = new ReadableStream<Uint8Array>({
      pull: (controller) => controller.enqueue(encoder.encode('data: x\n\n')),
      cancel: () => {
        isCancelled = true;
      },
    });
    for await (const event of readEvents(body)) {
      assert.equal(event.data, 'x');
      break;
    }
    assert.equal(isCancelled, true);
  });
});

describe('thinking inside the text', () => {
  it('is held back, however the marks are cut', () => {
    const text = '\n<think>one < two</think>\n\nThe answer.';
    assert.equal(shownOf([text]), 'The answer.');
    assert.equal(shownOf([...text]), 'The answer.');
  });

  it('leaves a text alone that has none', () => {
    for (const text of ['The answer.', '<b>bold</b>', '<th', '  two spaces', '']) assert.equal(shownOf([...text]), text);
  });

  it('is never shown when it was cut at the limit', () => {
    assert.equal(shownOf(['<think>and so on']), '');
  });

  it('is taken off when only its end is there', () => {
    assert.equal(withoutThoughts('and so on</think>\n\nThe answer.'), 'The answer.');
  });
});

describe('waiting', () => {
  it('asks a busy place three times, and then says how long to wait', async () => {
    assert.deepEqual(await triesFor(failing('overloaded')), { tries: 3, waits: [2000, 6000], retryAfterMs: 18_000 });
  });

  it('asks once where a second time would cost money or change nothing', async () => {
    const once = { tries: 1, waits: [], retryAfterMs: null };
    assert.deepEqual(await triesFor(failing('overloaded', true)), once);
    assert.deepEqual(await triesFor(failing('key-rejected')), once);
    assert.deepEqual(await triesFor(failing('overloaded'), { canRepeat: false }), once);
  });

  it('ends a sleep when the caller stops', async () => {
    const stop = new AbortController();
    const long = sleep(60_000, stop.signal);
    stop.abort();
    await long;
  });
});

describe('the row of questions', () => {
  it('lets a tap go before the background, and only so many at once', async () => {
    const slots = createSlots(1);
    const order: string[] = [];
    const wait = async (name: string, isBackground: boolean): Promise<void> => {
      const release = await slots.take({ isBackground, signal: undefined });
      order.push(name);
      await Promise.resolve();
      release?.();
    };
    await Promise.all([wait('first', true), wait('later', true), wait('tap', false)]);
    assert.deepEqual(order, ['first', 'tap', 'later']);
  });

  it('forgets a question that was stopped while it waited', async () => {
    const slots = createSlots(1);
    const release = await slots.take({ isBackground: false, signal: undefined });
    const stop = new AbortController();
    const stopped = slots.take({ isBackground: false, signal: stop.signal });
    const next = slots.take({ isBackground: false, signal: undefined });
    stop.abort();
    assert.equal(await stopped, null);
    release?.();
    assert.notEqual(await next, null);
  });
});
