/**
 * Both ends of the MessagePort between the maker and the page. The worker asks, the page passes each question to its
 * router and each answer back. A key is on neither side: the router asks the gate that holds it.
 */
import { NO_USAGE, type AskResult } from '#app/lib/ai/model/port';
import { reportError } from '#app/lib/report-error';
import type { KnownWord } from '../forms/known-words';
import type { MakerPort, ModelFacts } from '../model-facts';
import type { PortCall, PortReply } from './protocol';

/** The end in the worker. */
export function askOverPort(port: MessagePort): MakerPort {
  const asks = new Map<number, (result: AskResult) => void>();
  const abouts = new Map<number, (facts: ModelFacts | null) => void>();
  const lists = new Map<number, (words: KnownWord[] | null) => void>();
  let lastId = 0;

  const post = (call: PortCall): void => port.postMessage(call, []);

  port.addEventListener('message', ({ data }: MessageEvent<PortReply>) => {
    if (data.type === 'about') {
      abouts.get(data.id)?.(data.facts);
      abouts.delete(data.id);
      return;
    }
    if (data.type === 'words') {
      lists.get(data.id)?.(data.words);
      lists.delete(data.id);
      return;
    }
    asks.get(data.id)?.(data.result);
    asks.delete(data.id);
  });
  port.start();

  return {
    ask: (ref, { signal, onDelta: _onDelta, ...request }) =>
      new Promise((resolve) => {
        const id = (lastId += 1);
        const abort = (): void => post({ type: 'abort', id });
        asks.set(id, (result) => {
          signal?.removeEventListener('abort', abort);
          resolve(result);
        });
        post({ type: 'ask', id, ref, request: { ...request, stream: false } });
        // Also when it was stopped before it began: the page then answers "stopped".
        if (signal?.aborted === true) abort();
        signal?.addEventListener('abort', abort);
      }),
    about: (ref) =>
      new Promise((resolve) => {
        const id = (lastId += 1);
        abouts.set(id, resolve);
        post({ type: 'about', id, ref });
      }),
    words: (lang) =>
      new Promise((resolve) => {
        const id = (lastId += 1);
        lists.set(id, resolve);
        post({ type: 'words', id, lang });
      }),
  };
}

/** A mistake of ours in the page. Nobody knows how far the question got. */
const BROKEN: AskResult = { ok: false, problem: 'failed', usage: NO_USAGE, retryAfterMs: null, mayHaveRun: true };

/** The end in the page. The returned function ends every question that is on its way and closes the port. */
export function answerOverPort(port: MessagePort, models: MakerPort): () => void {
  const running = new Map<number, AbortController>();
  const post = (reply: PortReply): void => port.postMessage(reply, []);

  async function ask({ id, ref, request: { stream: _stream, ...request } }: Extract<PortCall, { type: 'ask' }>): Promise<void> {
    const controller = new AbortController();
    running.set(id, controller);
    try {
      post({ type: 'answer', id, result: await models.ask(ref, { ...request, signal: controller.signal }) });
    } catch (cause) {
      reportError(cause, { scope: 'own-course', step: 'ask' });
      post({ type: 'answer', id, result: BROKEN });
    } finally {
      running.delete(id);
    }
  }

  /** The maker waits for this, so it answers in every case. */
  async function about({ id, ref }: Extract<PortCall, { type: 'about' }>): Promise<void> {
    try {
      post({ type: 'about', id, facts: await models.about(ref) });
    } catch (cause) {
      reportError(cause, { scope: 'own-course', step: 'about' });
      post({ type: 'about', id, facts: null });
    }
  }

  /** Without the list the maker checks fewer words, so a list that cannot be read stops nothing. */
  async function words({ id, lang }: Extract<PortCall, { type: 'words' }>): Promise<void> {
    try {
      post({ type: 'words', id, words: await models.words(lang) });
    } catch (cause) {
      reportError(cause, { scope: 'own-course', step: 'words' });
      post({ type: 'words', id, words: null });
    }
  }

  port.addEventListener('message', ({ data }: MessageEvent<PortCall>) => {
    if (data.type === 'ask') void ask(data);
    if (data.type === 'about') void about(data);
    if (data.type === 'words') void words(data);
    if (data.type === 'abort') running.get(data.id)?.abort();
  });
  port.start();

  return () => {
    for (const controller of running.values()) controller.abort();
    port.close();
  };
}
