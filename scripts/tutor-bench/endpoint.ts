/**
 * A model behind an OpenAI-compatible endpoint, behind the same LanguageModel port as the model of the device.
 * The key comes from the environment. A request carries no name of ours: no Referer and no title.
 * Every answer is written down, so a second run pays nothing twice, and the spending has a hard limit.
 */
import { createHash } from 'node:crypto';
import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { z } from 'zod';

import type { GenerateRequest, GenerateResult, LanguageModel } from '#app/lib/ai/contracts';
import type { JsonAsk } from '#app/lib/ai/model/port';

export const ENDPOINT = 'https://openrouter.ai/api/v1';
const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/160.0.0.0 Safari/537.36';
/** Thinking tokens count against max_tokens, so a model that always thinks gets room on top of the asked text. */
const THINKING_ROOM = 2000;
/** About the longest text that the asked number of tokens can hold. */
const CHARS_PER_TOKEN = 5;
const ATTEMPTS = 5;
const RETRY_STATUS = new Set([408, 429, 500, 502, 503, 504, 524, 529]);

export type Thinking = 'off' | 'low' | 'medium' | 'none';

export interface EndpointModel {
  id: string;
  /** The lowest one that it takes. 'none': the model has no thinking to set. */
  thinking: Thinking;
  /** true: no provider of it takes a temperature, and one that must take every field would refuse the question. */
  hasOwnTemperature?: boolean;
}

const reasoningOf = (thinking: Thinking) =>
  thinking === 'none' ? undefined
  : thinking === 'off' ? { enabled: false }
  : { effort: thinking };

const answerSchema = z.object({
  choices: z
    .array(z.object({ message: z.object({ content: z.string().nullish() }), finish_reason: z.string().nullish() }))
    .min(1),
  usage: z.object({
    completion_tokens: z.number(),
    cost: z.number().default(0),
    // With a key of the provider stored at the endpoint, the provider bills the call and "cost" is 0.
    is_byok: z.boolean().nullish(),
    cost_details: z.object({ upstream_inference_cost: z.number().nullish() }).nullish(),
  }),
});

function dollarsOf({ cost, is_byok, cost_details }: z.infer<typeof answerSchema>['usage']): number {
  return is_byok === true ? cost + (cost_details?.upstream_inference_cost ?? 0) : cost;
}

const storedSchema = z.object({
  key: z.string(),
  text: z.string(),
  finish: z.enum(['stop', 'length']),
  tokens: z.number(),
  ms: z.number(),
});
type Stored = z.infer<typeof storedSchema>;

const costSchema = z.object({ cost: z.number() });

export interface Ledger {
  /** Dollars spent by every run that wrote into this folder. */
  spent(): number;
  add(model: string, cost: number): void;
  assertRoom(): void;
}

export function openLedger(dir: string, limit: number): Ledger {
  mkdirSync(dir, { recursive: true });
  const path = join(dir, 'spend.jsonl');
  const read = () =>
    existsSync(path) ?
      readFileSync(path, 'utf8')
        .split('\n')
        .filter(Boolean)
        .reduce((sum, line) => sum + costSchema.parse(JSON.parse(line)).cost, 0)
    : 0;
  return {
    spent: read,
    add: (model, cost) => appendFileSync(path, `${JSON.stringify({ model, cost })}\n`),
    assertRoom() {
      const spent = read();
      if (spent >= limit) throw new Error(`The budget of ${limit} dollars is used up (${spent.toFixed(2)}).`);
    },
  };
}

function openCache(dir: string, model: string) {
  mkdirSync(join(dir, 'cache'), { recursive: true });
  const path = join(dir, 'cache', `${model.replaceAll('/', '_')}.jsonl`);
  const lines = existsSync(path) ? readFileSync(path, 'utf8').split('\n').filter(Boolean) : [];
  const known = new Map(lines.map((line) => storedSchema.parse(JSON.parse(line))).map((row) => [row.key, row]));
  return {
    get: (key: string) => known.get(key),
    put(row: Stored) {
      known.set(row.key, row);
      appendFileSync(path, `${JSON.stringify(row)}\n`);
    },
  };
}

export interface CallOptions {
  body: string;
  signal?: AbortSignal;
}

/** One request with retries. Only the key goes with it. */
export async function post({ body, signal }: CallOptions): Promise<string> {
  const key = process.env.OPENROUTER_API_KEY;
  if (key === undefined) throw new Error('OPENROUTER_API_KEY is not in the environment.');
  let last = '';
  for (let attempt = 1; attempt <= ATTEMPTS; attempt += 1) {
    const response = await fetch(`${ENDPOINT}/chat/completions`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', 'User-Agent': USER_AGENT },
      body,
      signal: signal ?? AbortSignal.timeout(180_000),
    }).catch((error: Error) => error);
    if (response instanceof Error) {
      signal?.throwIfAborted();
      last = response.message;
      await sleep(2000 * attempt);
      continue;
    }
    const text = await response.text();
    // A provider that broke answers 200 with an error inside.
    if (response.ok && text.includes('"choices"')) return text;
    last = `${response.status} ${text.slice(0, 300)}`;
    if (!response.ok && !RETRY_STATUS.has(response.status)) break;
    await sleep(2000 * attempt);
  }
  throw new Error(`The endpoint gave no answer: ${last}`);
}

export interface EndpointRequest extends GenerateRequest {
  /** Set: the provider holds the model to this schema. */
  json?: JsonAsk;
}

export interface EndpointOptions {
  model: EndpointModel;
  dir: string;
  ledger: Ledger;
}

const formatOf = (json: JsonAsk | undefined) =>
  json === undefined ? undefined : { type: 'json_schema', json_schema: { name: json.name, strict: true, schema: json.schema } };

/** One question to the endpoint, out of the cache where it was asked before. */
export function createEndpointAsk({ model, dir, ledger }: EndpointOptions): (request: EndpointRequest) => Promise<Stored> {
  const cache = openCache(dir, model.id);
  const thinks = model.thinking === 'low' || model.thinking === 'medium';

  return async (request) => {
    const body = JSON.stringify({
      model: model.id,
      messages: [{ role: 'system', content: request.system }, ...request.messages],
      max_tokens: request.maxTokens + (thinks ? THINKING_ROOM : 0),
      temperature: request.json !== undefined && model.hasOwnTemperature === true ? undefined : (request.temperature ?? 0),
      reasoning: reasoningOf(model.thinking),
      usage: { include: true },
      response_format: formatOf(request.json),
      // Without it a provider that knows no schema would drop the field and answer in prose.
      provider: request.json === undefined ? undefined : { require_parameters: true },
    });
    const key = createHash('sha256').update(body).digest('hex');
    const known = cache.get(key);
    if (known !== undefined) return known;
    ledger.assertRoom();
    const started = performance.now();
    const answer = answerSchema.parse(JSON.parse(await post({ body, signal: request.signal })));
    const ms = Math.round(performance.now() - started);
    ledger.add(model.id, dollarsOf(answer.usage));
    const [choice] = answer.choices;
    const content = choice.message.content ?? '';
    const limit = request.maxTokens * CHARS_PER_TOKEN;
    const isCut = choice.finish_reason === 'length' || content.length > limit;
    const row: Stored = {
      key,
      text: content.slice(0, limit),
      finish: isCut ? 'length' : 'stop',
      tokens: answer.usage.completion_tokens,
      ms,
    };
    cache.put(row);
    return row;
  };
}

export function createEndpointModel(opts: EndpointOptions): LanguageModel {
  const ask = createEndpointAsk(opts);
  return {
    modelId: opts.model.id,
    runtime: 'litert',
    status: async () => ({ state: 'ready' }),
    load: async () => {},
    unload: async () => {},
    async generate(request): Promise<GenerateResult> {
      const { text, finish, tokens, ms } = await ask(request);
      return { text, finish, stats: { ttftMs: ms, tokens, tps: 0 } };
    },
  };
}
