/**
 * What the first build of the maker said to openrouter.ai and read from it. THE APP DOES NOT USE IT: the maker asks
 * through the model layer. scripts/own-course/maker-try.ts does, until the chat adapter of app/lib/ai/model/adapters/
 * is there. Then this file goes, and listed-prices.ts with the old screens of Settings.
 */
import { z } from 'zod';

import type { Price } from '#app/lib/ai/model/port';
import type { Prompt } from '../prompts';

type Problem = 'network' | 'key-ended' | 'no-money' | 'busy' | 'model-unavailable' | 'refused' | 'unreadable' | 'stopped';

export interface AskInput {
  step: string;
  model: string;
  schema: z.core.JSONSchema.BaseSchema;
  prompt: Prompt;
  effort: 'low' | 'medium';
  maxTokens: number;
}

export type Answer = { ok: true; text: string; usd: number } | { ok: false; problem: Problem; usd: number; retryAfterMs: number | null };

const API = 'https://openrouter.ai/api/v1';
/** The longest wait that a `Retry-After` gets. */
const MAX_WAIT_MS = 60_000;
const WAIT_MS = 3000;

const errorSchema = z.object({ code: z.union([z.number(), z.string()]).nullish(), message: z.string().nullish() });
const usageSchema = z.object({ cost: z.number().nullish(), cost_details: z.object({ upstream_inference_cost: z.number().nullish() }).nullish() });
const replySchema = z.object({
  error: errorSchema.nullish(),
  usage: usageSchema.nullish(),
  choices: z
    .array(
      z.object({
        error: errorSchema.nullish(),
        finish_reason: z.string().nullish(),
        message: z.object({ content: z.string().nullish(), refusal: z.string().nullish() }).nullish(),
      }),
    )
    .nullish(),
});
const keySchema = z.object({
  data: z.object({ limit: z.number().nullish(), limit_remaining: z.number().nullish(), expires_at: z.string().nullish() }),
});
const exchangeSchema = z.object({ key: z.string().min(1) });
const modelsSchema = z.object({
  data: z.array(z.object({ id: z.string(), pricing: z.object({ prompt: z.coerce.number(), completion: z.coerce.number() }).nullish() })),
});

export interface KeyInfo {
  limitUsd: number | null;
  leftUsd: number | null;
  endsAt: string | null;
}

export type KeyAnswer = { ok: true; info: KeyInfo } | { ok: false; problem: Problem };

interface Failure {
  problem: Problem;
  retryAfterMs: number | null;
}

/** What a status, or the code inside a 200, means. */
function failureOf({ code, message, retryAfter }: { code: number; message: string; retryAfter: number | null }): Failure {
  const later = retryAfter === null ? WAIT_MS : Math.min(retryAfter * 1000, MAX_WAIT_MS);
  if (code === 401) return { problem: 'key-ended', retryAfterMs: null };
  // With a Retry-After, 402 means too much is in flight and not that the money is gone.
  if (code === 402) return { problem: 'no-money', retryAfterMs: retryAfter === null ? null : later };
  if (code === 403) return { problem: /limit|credit/iu.test(message) ? 'no-money' : 'refused', retryAfterMs: null };
  if (code === 404 || code === 400 || code === 422) return { problem: 'model-unavailable', retryAfterMs: null };
  return { problem: 'busy', retryAfterMs: later };
}

/** Only a provider that cannot take the strict schema answers like this. */
function mayLackSchemas(status: number, retryAfter: number | null): boolean {
  return status === 400 || status === 404 || status === 422 || (status === 503 && retryAfter === null);
}

/** Without the code fence that some models put around their JSON. */
function withoutFence(text: string): string {
  return text.trim().replace(/^```(?:json)?\s*|\s*```$/gu, '');
}

function costOf(usage: z.infer<typeof usageSchema> | null | undefined): number {
  return Math.max(usage?.cost ?? 0, usage?.cost_details?.upstream_inference_cost ?? 0);
}

async function bodyOf(response: Response): Promise<z.infer<typeof replySchema>> {
  try {
    return replySchema.parse(JSON.parse(await response.text()));
  } catch {
    // Cut off, or no JSON at all.
    return { error: null, usage: null, choices: null };
  }
}

export interface OpenRouter {
  ask: (input: AskInput, options: { key: string; signal: AbortSignal }) => Promise<Answer>;
  keyInfo: (key: string) => Promise<KeyAnswer>;
  /** The key for a code of the sign-in, or null. */
  exchange: (input: { code: string; verifier: string }) => Promise<string | null>;
  prices: () => Promise<ReadonlyMap<string, Price>>;
}

function authorized(key: string) {
  return { Authorization: `Bearer ${key}` };
}

export function createOpenRouter(send: typeof fetch): OpenRouter {
  /** No Referer, no cookies, and no header that names this app. */
  const reach = (path: string, init: RequestInit): Promise<Response> =>
    send(`${API}${path}`, { ...init, referrerPolicy: 'no-referrer', credentials: 'omit', cache: 'no-store' });

  function post({ step, model, schema, prompt, effort, maxTokens }: AskInput, isStrict: boolean, { key, signal }: { key: string; signal: AbortSignal }) {
    const system = isStrict ? prompt.system : `${prompt.system}\n\nAnswer with one JSON object and nothing else. It has to fit this JSON schema:\n${JSON.stringify(schema)}`;
    const strict = {
      response_format: { type: 'json_schema', json_schema: { name: step.replaceAll(/\W/gu, '_'), strict: true, schema } },
      reasoning: { effort },
    };
    return reach('/chat/completions', {
      method: 'POST',
      signal,
      headers: { ...authorized(key), 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: prompt.user },
        ],
        max_tokens: maxTokens,
        provider: { require_parameters: isStrict, data_collection: 'deny' },
        ...(isStrict ? strict : null),
      }),
    });
  }

  async function read(response: Response): Promise<Answer> {
    const retryHeader = Number(response.headers.get('Retry-After') ?? Number.NaN);
    const retryAfter = Number.isFinite(retryHeader) && retryHeader > 0 ? retryHeader : null;
    const body = await bodyOf(response);
    const usd = costOf(body.usage);
    const choice = body.choices?.[0];
    const error = body.error ?? choice?.error;
    if (!response.ok || error) {
      const inner = Number(error?.code);
      const code = response.ok ? (Number.isFinite(inner) ? inner : 502) : response.status;
      return { ok: false, usd, ...failureOf({ code, message: error?.message ?? '', retryAfter }) };
    }
    if (choice?.message?.refusal || choice?.finish_reason === 'content_filter') return { ok: false, usd, problem: 'refused', retryAfterMs: 0 };
    const text = choice?.message?.content;
    if (!text || choice.finish_reason === 'length') return { ok: false, usd, problem: 'unreadable', retryAfterMs: 0 };
    return { ok: true, usd, text: withoutFence(text) };
  }

  async function ask(input: AskInput, options: { key: string; signal: AbortSignal }): Promise<Answer> {
    try {
      const first = await post(input, true, options);
      const retryAfter = first.headers.get('Retry-After') === null ? null : 1;
      if (!mayLackSchemas(first.status, retryAfter)) return await read(first);
      return await read(await post(input, false, options));
    } catch {
      // No answer at all, or one that broke off.
      return { ok: false, usd: 0, problem: options.signal.aborted ? 'stopped' : 'network', retryAfterMs: options.signal.aborted ? null : WAIT_MS };
    }
  }

  async function keyInfo(key: string): Promise<KeyAnswer> {
    try {
      const response = await reach('/key', { headers: authorized(key) });
      if (!response.ok) return { ok: false, problem: response.status === 401 || response.status === 403 ? 'key-ended' : 'busy' };
      const { data } = keySchema.parse(await response.json());
      return { ok: true, info: { limitUsd: data.limit ?? null, leftUsd: data.limit_remaining ?? null, endsAt: data.expires_at ?? null } };
    } catch {
      return { ok: false, problem: 'network' };
    }
  }

  async function exchange({ code, verifier }: { code: string; verifier: string }): Promise<string | null> {
    try {
      const response = await reach('/auth/keys', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code, code_verifier: verifier, code_challenge_method: 'S256' }),
      });
      if (!response.ok) return null;
      return exchangeSchema.parse(await response.json()).key;
    } catch {
      return null;
    }
  }

  async function prices(): Promise<ReadonlyMap<string, Price>> {
    try {
      const response = await reach('/models', {});
      const { data } = modelsSchema.parse(await response.json());
      return new Map(data.flatMap(({ id, pricing }) => (pricing && pricing.completion >= 0 && pricing.prompt >= 0 ? [[id, pricing]] : [])));
    } catch {
      // The limit then counts with the price of a dear model, see the maker.
      return new Map();
    }
  }

  return { ask, keyInfo, exchange, prices };
}
