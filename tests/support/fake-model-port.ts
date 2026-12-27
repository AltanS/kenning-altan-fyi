/**
 * A ModelPort with no model behind it, for every test of the tutor, the course maker and the screens.
 *
 * It answers what the test says, streams where a stream is asked for, and keeps what it was asked. It has one model
 * per class (FAKE_MODELS), so a test asks as the app does and still knows how the question will be put.
 */
import type { GateTarget } from '#app/lib/ai/model/gate-rpc';
import {
  defaultCaps,
  dialectOf,
  NO_USAGE,
  type AiProblem,
  type AskRequest,
  type AskResult,
  type Connection,
  type ModelInfo,
  type ModelPort,
  type ModelRef,
  type ProviderId,
} from '#app/lib/ai/model/port';
import { MODEL_CLASSES, type ModelClass } from '#app/lib/ai/tutor/ask-table';

export interface FakeModel {
  ref: ModelRef;
  connection: Connection;
  info: ModelInfo;
}

interface FakeModelInput {
  provider: ProviderId;
  model: string;
  label: string;
  target: GateTarget | null;
  /** null: a free place. */
  price: ModelInfo['price'];
}

function fakeModel({ provider, model, label, target, price }: FakeModelInput): FakeModel {
  const dialect = dialectOf(provider);
  const id = 'fake-' + provider;
  return {
    ref: { connectionId: id, model },
    connection: { id, provider, protocol: dialect.protocol, place: dialect.place, baseUrl: dialect.baseUrl, target, label, addedAt: 0 },
    info: { id: model, name: null, caps: defaultCaps(dialect), capsFrom: 'default', price, priceFrom: price === null ? 'free' : 'bundled' },
  };
}

/** One model of each class: `rowOf()` of the ask table puts each id into the class it stands under. */
export const FAKE_MODELS = {
  small: fakeModel({ provider: 'device', model: 'gemma-4-E4B-it-web@3904d826', label: 'This device', target: null, price: null }),
  middle: fakeModel({ provider: 'openrouter', model: 'google/gemini-3.8-flash', label: 'OpenRouter', target: 'openrouter', price: { prompt: 0.5 / 1e6, completion: 3 / 1e6 } }),
  capable: fakeModel({ provider: 'anthropic', model: 'claude-sonnet-5-6', label: 'Anthropic', target: 'anthropic', price: { prompt: 3 / 1e6, completion: 15 / 1e6 } }),
} as const satisfies Record<ModelClass, FakeModel>;

/** One question, as it reached the port. */
export interface FakeAsk {
  ref: ModelRef;
  /** The class of the model that was asked. */
  cls: ModelClass;
  request: AskRequest;
}

export interface FakeText {
  text: string;
  /** How the text is cut when it streams. Left out: word by word. */
  chunks?: readonly string[];
  finish?: 'stop' | 'length';
}

export interface FakeProblem {
  problem: AiProblem;
  /** What a stream wrote before it broke. */
  after?: readonly string[];
  retryAfterMs?: number;
  mayHaveRun?: boolean;
}

export type FakeReply = FakeText | FakeProblem;

/** A list is read in turn, and a question too many throws. A function sees the question, so it can answer by class or by `purpose`. */
export type FakeScript = readonly FakeReply[] | ((ask: FakeAsk) => FakeReply | Promise<FakeReply>);

export interface FakeModelPort extends ModelPort {
  /** Every question, the oldest first. */
  readonly asked: readonly FakeAsk[];
}

export function createFakeModelPort(script: FakeScript): FakeModelPort {
  const asked: FakeAsk[] = [];

  function replyTo(ask: FakeAsk): FakeReply | Promise<FakeReply> {
    if (script instanceof Function) return script(ask);
    const reply = script[asked.length - 1];
    if (reply === undefined) throw new Error('The fake port has no answer for question ' + asked.length + ', "' + ask.request.purpose + '".');
    return reply;
  }

  return {
    asked,
    async ask(ref, request) {
      const cls = classOf(ref);
      if (cls === null) return refusal({ problem: 'not-connected' });
      const ask = { ref, cls, request };
      asked.push(ask);
      const reply = await untilStopped(replyTo(ask), request.signal);
      if (reply === null || !(await stream(chunksOf(reply), request))) return refusal({ problem: 'stopped' });
      return 'problem' in reply ? refusal(reply) : answer(reply, ask);
    },
    async info(ref) {
      const cls = classOf(ref);
      return cls === null ? null : FAKE_MODELS[cls].info;
    },
  };
}

function classOf(ref: ModelRef): ModelClass | null {
  const isIt = (known: ModelRef): boolean => known.connectionId === ref.connectionId && known.model === ref.model;
  return MODEL_CLASSES.find((cls) => isIt(FAKE_MODELS[cls].ref)) ?? null;
}

/** null when the caller stopped first. */
async function untilStopped(reply: FakeReply | Promise<FakeReply>, signal: AbortSignal | undefined): Promise<FakeReply | null> {
  if (signal === undefined) return reply;
  if (signal.aborted) return null;
  const stopped = new Promise<null>((resolve) => {
    signal.addEventListener('abort', () => resolve(null), { once: true });
  });
  return Promise.race([reply, stopped]);
}

function chunksOf(reply: FakeReply): readonly string[] {
  if ('problem' in reply) return reply.after ?? [];
  return reply.chunks ?? reply.text.split(/(?<=\s)/u);
}

/** Each chunk arrives in a turn of its own. false when the caller stopped in between. */
async function stream(chunks: readonly string[], { onDelta, signal }: AskRequest): Promise<boolean> {
  if (onDelta === undefined) return signal?.aborted !== true;
  for (const chunk of chunks) {
    await Promise.resolve();
    if (signal?.aborted === true) return false;
    onDelta(chunk);
  }
  return true;
}

function refusal({ problem, retryAfterMs = null, mayHaveRun = false }: Omit<FakeProblem, 'retryAfterMs'> & { retryAfterMs?: number | null }): AskResult {
  return { ok: false, problem, usage: NO_USAGE, retryAfterMs, mayHaveRun };
}

/** About three letters make a token, as the app counts them. */
const tokensOf = (text: string): number => Math.ceil(text.length / 3);

function answer(reply: FakeText, { request, cls, ref }: FakeAsk): AskResult {
  const { price, caps } = FAKE_MODELS[cls].info;
  const inputTokens = tokensOf(request.system + request.messages.map((message) => message.content).join(''));
  const outputTokens = tokensOf(reply.text);
  return {
    ok: true,
    text: reply.text,
    finish: reply.finish ?? 'stop',
    usage:
      price === null
        ? { inputTokens, outputTokens, usd: 0, usdFrom: 'free' }
        : { inputTokens, outputTokens, usd: inputTokens * price.prompt + outputTokens * price.completion, usdFrom: 'computed' },
    schemaLevel: request.json === undefined ? null : caps.schema,
    model: ref.model,
    ms: { first: 1, total: 2 },
  };
}
