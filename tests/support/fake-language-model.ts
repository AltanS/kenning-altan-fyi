/**
 * A Prompt API with no model behind it. It does what Chrome 159 did when it was asked (tried by hand on 2026-12-27):
 * the languages it has, a schema in a stream, and the errors with their names. Two things are stricter here: a download
 * always needs a tap, and Chrome is content with any earlier one.
 */
import type { BrowserModelEnv } from '#app/lib/ai/model/adapters/browser';

const KNOWN: ReadonlySet<string> = new Set(['en', 'es', 'de', 'fr', 'ja']);

export interface FakeReply {
  /** The pieces of the stream. */
  words?: readonly string[];
  /** The name of the error that ends the stream after the words. */
  error?: string;
  /** Never ends by itself, so only a signal or `destroy` ends it. */
  hangs?: boolean;
}

export interface FakeSession {
  options: Parameters<ChromeLanguageModelApi['create']>[0];
  prompts: { input: string; options: ChromePromptOptions }[];
  isDestroyed: boolean;
}

export interface FakeLanguageModelInput {
  availability?: ChromeAvailability;
  /** One for each prompt, the last one again for every prompt after it. */
  replies?: readonly FakeReply[];
  /** Whether everything here happens inside a tap. Only a download asks for one. */
  isTapped?: boolean;
  isEdge?: boolean;
}

export interface FakeLanguageModel {
  env: BrowserModelEnv;
  sessions: readonly FakeSession[];
  /** What the disk holds now. */
  availability: ChromeAvailability;
}

function listenTo(signal: AbortSignal | undefined, onStop: () => void): void {
  if (signal?.aborted === true) onStop();
  signal?.addEventListener('abort', onStop, { once: true });
}

export function createFakeLanguageModel(input: FakeLanguageModelInput = {}): FakeLanguageModel {
  const { replies = [{ words: ['Hallo'] }], isTapped = false, isEdge = false } = input;
  const sessions: FakeSession[] = [];
  let asked = 0;
  let time = 0;

  function streamOf({ words = [], error, hangs = false }: FakeReply, signal: AbortSignal | undefined): ReadableStream<string> {
    const pieces = [...words];
    return new ReadableStream<string>({
      start: (controller) => listenTo(signal, () => controller.error(new DOMException('stopped', 'AbortError'))),
      pull(controller) {
        const next = pieces.shift();
        if (next !== undefined) return controller.enqueue(next);
        if (hangs) return new Promise(() => {});
        if (error !== undefined) return controller.error(new DOMException('no', error));
        return controller.close();
      },
    });
  }

  const fake: FakeLanguageModel = {
    availability: input.availability ?? 'available',
    sessions,
    env: {
      api: () => api,
      isEdge: () => isEdge,
      isTapped: () => isTapped,
      wait: () => Promise.resolve(),
      now: () => (time += 10),
    },
  };

  const knowsAll = ({ expectedInputs, expectedOutputs }: ChromeLanguageModelOptions): boolean =>
    [...expectedInputs, ...expectedOutputs].every(({ languages }) => languages.every((lang) => KNOWN.has(lang)));

  const api: ChromeLanguageModelApi = {
    availability: async (options) => (knowsAll(options) ? fake.availability : 'unavailable'),
    async create(options) {
      if (options.signal?.aborted === true) throw new DOMException('stopped', 'AbortError');
      if (!knowsAll(options)) throw new DOMException('no such language', 'NotSupportedError');
      if (fake.availability !== 'available') {
        if (!isTapped) throw new DOMException('no tap', 'NotAllowedError');
        options.monitor?.({ addEventListener: (_type, listener) => [0, 0.5, 1].forEach((loaded) => listener({ loaded })) });
        await Promise.resolve();
        fake.availability = 'available';
      }
      const session: FakeSession = { options, prompts: [], isDestroyed: false };
      sessions.push(session);
      return {
        promptStreaming(input_, promptOptions = {}) {
          session.prompts.push({ input: input_, options: promptOptions });
          const reply = replies[Math.min(asked, replies.length - 1)] ?? {};
          asked += 1;
          return streamOf(reply, promptOptions.signal);
        },
        destroy: () => void (session.isDestroyed = true),
      };
    },
  };
  return fake;
}
