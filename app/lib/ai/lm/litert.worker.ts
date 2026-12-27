/**
 * The model on the graphics chip. A classic script: in a module worker the LiteRT loader falls back to eval(),
 * which our CSP forbids.
 */
import {
  Engine,
  loadLiteRtLm,
  SamplerType,
  type Conversation,
  type ConversationConfig,
  type Message,
} from '@litert-lm/core';
import type { GenerateResult } from '#app/lib/ai/contracts';
import type { ClientMessage, GenerateJob, LoadJob, WorkerMessage } from '#app/lib/ai/lm/protocol';
import { serveModel, takeModelLock, type LoadEvents } from '#app/lib/ai/lm/worker-host';
import { openBigFile } from '#app/lib/packs/read';

const PROGRESS_STEP_BYTES = 64e6;

let engine: Engine | null = null;
/**
 * The limit of a conversation is fixed when it is made, and a clone keeps it. Every request has its own maxTokens, so
 * the conversation gets the whole window and the loop below stops at the asked number.
 */
let windowTokens = 0;
/** The fixed prompt, prefilled once. The original runs and the clone is kept: a base cannot be cloned twice. */
let base: { key: string; conversation: Conversation } | null = null;
/** The live conversation of a talk, with the history it has seen. */
let talk: { key: string; conversation: Conversation } | null = null;

function configOf(job: GenerateJob, history: GenerateJob['messages'], prefill: boolean): ConversationConfig {
  const turns = history.map((turn) => ({
    role: turn.role === 'assistant' ? 'model' : turn.role,
    content: turn.content,
  }));
  return {
    initialMessages: [{ role: 'system', content: job.system }, ...turns],
    samplerConfig:
      job.temperature > 0 ?
        { type: SamplerType.TOP_P, p: 0.95, k: 64, temperature: job.temperature, seed: 1 }
      : { type: SamplerType.TOP_K, k: 1, temperature: 0 },
    thinkingConfig: { enableThinking: false },
    sessionConfig: { maxOutputTokens: windowTokens },
    prefillPrefaceOnInit: prefill,
  };
}

function keyOf(job: GenerateJob, history: GenerateJob['messages']): string {
  return JSON.stringify([job.system, job.temperature, history]);
}

async function fromBase(running: Engine, job: GenerateJob): Promise<Conversation> {
  const key = keyOf(job, []);
  if (base?.key !== key) {
    await base?.conversation[Symbol.asyncDispose]();
    base = { key, conversation: await running.createConversation(configOf(job, [], true)) };
  }
  const original = base.conversation;
  base = { key, conversation: await original.clone() };
  return original;
}

async function conversationFor(running: Engine, job: GenerateJob): Promise<Conversation> {
  const history = job.messages.slice(0, -1);
  if (history.length === 0) return fromBase(running, job);
  const live = talk;
  talk = null;
  if (live?.key === keyOf(job, history)) return live.conversation;
  await live?.conversation[Symbol.asyncDispose]();
  return running.createConversation(configOf(job, history, false));
}

function textOf(message: Message): string {
  const { content } = message;
  if (content === undefined) return '';
  if (!Array.isArray(content)) return content;
  return content.map((part) => (part.type === 'text' ? String(part.text) : '')).join('');
}

async function generate(
  job: GenerateJob,
  onToken: (chunk: string) => void,
  signal: AbortSignal,
): Promise<GenerateResult> {
  if (engine === null) throw new Error('generate before load');
  const user = job.messages.at(-1);
  if (user === undefined) throw new Error('generate with no message');
  const started = performance.now();
  const conversation = await conversationFor(engine, job);
  const cancel = () => conversation.cancel();
  signal.addEventListener('abort', cancel, { once: true });

  let text = '';
  let tokens = 0;
  let ttftMs = 0;
  let isFull = false;
  try {
    if (!signal.aborted) {
      const reader = conversation.sendMessageStream(user.content).getReader();
      for (let next = await reader.read(); !next.done; next = await reader.read()) {
        const chunk = textOf(next.value);
        if (next.value.finish_reason === 'max_tokens') isFull = true;
        if (chunk === '') continue;
        if (tokens === 0) ttftMs = performance.now() - started;
        tokens += 1;
        text += chunk;
        onToken(chunk);
        if (signal.aborted) break;
        if (tokens < job.maxTokens) continue;
        isFull = true;
        conversation.cancel();
        break;
      }
    }
  } catch (error) {
    // A cancelled stream may end with an error, which is the answer we asked for.
    if (!signal.aborted && !isFull) throw error;
  } finally {
    signal.removeEventListener('abort', cancel);
  }

  const info = await conversation.getBenchmarkInfo().catch(() => null);
  const count = info?.lastDecodeTokenCount ?? tokens;
  // null after a cancel: the conversation then has no count any more.
  const all = await conversation.getTokenCount().catch(() => null);
  const stats = { ttftMs, tokens: count, tps: info?.lastDecodeTokensPerSecond ?? 0, ...(all === null ? null : { inputTokens: Math.max(0, all - count) }) };
  if (count >= job.maxTokens) isFull = true;
  // A cancelled conversation cannot be used again, so only a talk turn that ran to its end is kept.
  const isReusable = !signal.aborted && !isFull && job.messages.length > 1;
  if (isReusable) talk = { key: keyOf(job, [...job.messages, { role: 'assistant', content: text }]), conversation };
  if (!isReusable) await conversation[Symbol.asyncDispose]();
  if (signal.aborted) return { text, finish: 'abort', stats };
  return { text, finish: isFull ? 'length' : 'stop', stats };
}

/** The engine reads the file in slices, and the slices are the only sign of how far it is. */
function reportReads(file: File, onProgress: (progress: number) => void): void {
  const slice = file.slice.bind(file);
  let read = 0;
  let reported = 0;
  file.slice = (start, end, type) => {
    read = Math.max(read, end ?? 0);
    if (read - reported > PROGRESS_STEP_BYTES) {
      reported = read;
      onProgress(Math.min(1, read / file.size));
    }
    return slice(start, end, type);
  };
}

async function load({ wasmUrl, modelUrl, contextTokens }: LoadJob, events: LoadEvents): Promise<void> {
  await loadLiteRtLm(wasmUrl);
  const model = await openBigFile(modelUrl);
  reportReads(model, events.progress);
  windowTokens = contextTokens;
  engine = await Engine.create({ model, maxNumTokens: contextTokens, benchmarkEnabled: true, modelCache: false });
  // The device is private in the type and the runtime has no event of its own for losing it.
  engine['webGpuDevice']?.lost.then((info: { message: string }) => events.deviceLost(info.message)).catch(() => {});
}

const handle = serveModel({
  runtime: { load, generate },
  takeLock: () => takeModelLock(navigator.locks),
  post: (message: WorkerMessage) => self.postMessage(message, {}),
});
self.addEventListener('message', (event: MessageEvent<ClientMessage>) => handle(event.data));
