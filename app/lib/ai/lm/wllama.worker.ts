/** The model on processor threads, for a laptop with no WebGPU. */
import { Wllama, type ChatCompletionMessage } from '@wllama/wllama';
import type { GenerateResult } from '#app/lib/ai/contracts';
import { ModelError } from '#app/lib/ai/lm/errors';
import type { ClientMessage, GenerateJob, LoadJob, WorkerMessage } from '#app/lib/ai/lm/protocol';
import { serveModel, takeModelLock } from '#app/lib/ai/lm/worker-host';
import { fileNameOf, servePacksFromCache } from '#app/lib/packs/read';

// The runtime fetches its own wasm, and that must work offline.
servePacksFromCache(self);

/** The runtime logs every token. */
const quiet = () => {};

let wllama: Wllama | null = null;

async function load({ wasmUrl, modelUrl, contextTokens }: LoadJob): Promise<void> {
  const runtime = new Wllama(
    { default: wasmUrl },
    { logger: { debug: quiet, log: quiet, warn: quiet, error: quiet } },
  );
  // Without this an older browser fetches a fallback runtime from a CDN.
  runtime.setCompat(null);
  // Opening through the cache manager takes 2.8 to 6.4 s, the same file as a plain Blob takes 10 s.
  const model = await runtime.cacheManager.open(fileNameOf(modelUrl));
  if (model === null) throw new ModelError('evicted', 'The model file is not on this device.');
  await runtime.loadModel([model], { n_ctx: contextTokens, n_parallel: 1, n_gpu_layers: 0, warmup: false });
  // One thread is too slow to be of any use.
  if (!runtime.isMultithread()) throw new ModelError('not-isolated', 'The runtime has one thread only.');
  wllama = runtime;
}

async function generate(
  job: GenerateJob,
  onToken: (chunk: string) => void,
  signal: AbortSignal,
): Promise<GenerateResult> {
  if (wllama === null) throw new Error('generate before load');
  const messages: ChatCompletionMessage[] = [{ role: 'system', content: job.system }, ...job.messages];
  const started = performance.now();
  let text = '';
  let ttftMs = 0;
  let tokens = 0;
  let tps = 0;
  let inputTokens = 0;
  let isFull = false;
  try {
    const stream = await wllama.createChatCompletion({
      messages,
      temperature: job.temperature,
      top_k: job.temperature > 0 ? undefined : 1,
      max_tokens: job.maxTokens,
      stream: true,
      cache_prompt: true,
      chat_template_kwargs: { enable_thinking: false },
      timings_per_token: true,
      abortSignal: signal,
    });
    for await (const chunk of stream) {
      const choice = chunk.choices[0];
      if (choice?.finish_reason === 'length') isFull = true;
      if (chunk.timings) {
        tokens = chunk.timings.predicted_n;
        tps = chunk.timings.predicted_per_second;
        inputTokens = chunk.timings.prompt_n + chunk.timings.cache_n;
      }
      const delta = choice?.delta.content;
      if (!delta) continue;
      if (text === '') ttftMs = performance.now() - started;
      text += delta;
      onToken(delta);
    }
  } catch (error) {
    // The runtime frees its slot before it throws, so it is ready for the next request here.
    if (!signal.aborted) throw error;
  }
  const stats = { ttftMs, tokens, tps, inputTokens };
  if (signal.aborted) return { text, finish: 'abort', stats };
  return { text, finish: isFull || tokens >= job.maxTokens ? 'length' : 'stop', stats };
}

const handle = serveModel({
  runtime: { load, generate },
  takeLock: () => takeModelLock(navigator.locks),
  post: (message: WorkerMessage) => self.postMessage(message, {}),
});
self.addEventListener('message', (event: MessageEvent<ClientMessage>) => handle(event.data));
