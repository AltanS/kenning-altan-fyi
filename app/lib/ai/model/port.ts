/**
 * F4 CONTRACT 1 of 7.
 * Owner after the fan-out: lead. LAYER proposes changes, the lead applies them.
 *
 * One port for every use of a language model: the tutor and the course maker call ModelPort and nothing else.
 * A provider is DATA (a Dialect row). A wire protocol is CODE (one adapter and one fake server each).
 * Base: research/providers-2026-12.md sections 1, 3, 5, 6 and 9.
 *
 * Decisions that this file fixes:
 *   1. Four protocols. Gemini gets no protocol of its own: its OpenAI-compatible address is one more Dialect row.
 *      If the live check (design/F4 9.4) shows that strict JSON or "thinking off" fails there, a fifth adapter
 *      goes behind this same port, and no caller changes.
 *   2. An answer is text. The caller validates JSON with its own schema. The adapter never repairs and never
 *      asks a paid question twice by itself.
 *   3. Every failure is one AiProblem. No text of a provider reaches a screen.
 */
import type { ChatMessage } from '#app/lib/ai/contracts';
import type { JsonObject } from '#app/lib/json';
import type { Lang } from '#app/lib/lang';
import type { GateTarget } from './gate-rpc';

// ───────────────────────── where a model runs ─────────────────────────

/**
 * 'device': our engine in this browser, with a model file that the learner downloaded from us.
 * 'browser': the model that the browser brings itself (Prompt API). Page only, no key.
 * 'this-computer': a server on a loopback address (Ollama, LM Studio, llama.cpp, Jan, vLLM).
 * 'home-network': a server on a private address over plain http. No key, see design/F4 2.4.
 * 'address': an https address that the learner typed. We cannot tell where that computer stands.
 * 'cloud': a named provider.
 */
export const PLACES = ['device', 'browser', 'this-computer', 'home-network', 'address', 'cloud'] as const;
export type Place = (typeof PLACES)[number];

/** The places where the browser itself stops every request to the internet (design/F4 2.2). */
export const LOCAL_PLACES: readonly Place[] = ['device', 'browser', 'this-computer', 'home-network'];

export function isLocal(place: Place): boolean {
  return LOCAL_PLACES.includes(place);
}

export const PROVIDER_IDS = [
  'device',
  'browser',
  'ollama',
  'lmstudio',
  'llamacpp',
  'jan',
  'vllm',
  'openrouter',
  'anthropic',
  'openai',
  'google',
  'mistral',
  /** Any other address that speaks chat completions: a typed https host, or a private http host. */
  'custom',
] as const;
export type ProviderId = (typeof PROVIDER_IDS)[number];

export const PROTOCOLS = ['chat-completions', 'anthropic-messages', 'prompt-api', 'device-engine'] as const;
export type Protocol = (typeof PROTOCOLS)[number];

// ───────────────────────── connections ─────────────────────────

/** One way to reach models, as it is kept on the device. It never holds a key. A type and not an interface, because a value of `kv` is JSON. */
export type Connection = {
  /** Random, made on this device. Never synced. */
  id: string;
  provider: ProviderId;
  protocol: Protocol;
  place: Place;
  /** "https://openrouter.ai/api/v1". null for 'device' and 'browser'. */
  baseUrl: string | null;
  /** What the gate of this connection is started with. null where there is no gate ('device', 'browser'). */
  target: GateTarget | null;
  /** The name the learner reads: "OpenRouter", "Ollama on this computer", or the host of a typed address. */
  label: string;
  addedAt: number;
};

/** A model at a connection. The value of a role. */
export type ModelRef = {
  connectionId: string;
  /** The id as the provider writes it. For 'device': the model id "file@hash" of the pack. */
  model: string;
};

export type Role = 'tutor' | 'fast' | 'advanced';
export type Roles = Record<Role, ModelRef | null>;

/**
 * What a screen shows for one connection.
 * 'unchecked': not since the page was opened. `since`: when the last check was, ms since 1970. null: never, or not known.
 * 'ready': `models` is how many models the last check has listed. 0: it answers, and nobody has read the list yet.
 * 'needs-key': the key was only in memory and the tab is new, or the provider ended the key.
 */
export type ConnectionState =
  | { state: 'unchecked'; since: number | null }
  | { state: 'checking' }
  | { state: 'ready'; account: AccountFacts | null; isKeyKept: boolean; models: number }
  | { state: 'needs-key' }
  | { state: 'problem'; problem: AiProblem };

export interface ConnectionView extends Connection {
  status: ConnectionState;
}

/** Only OpenRouter tells these. null fields: the provider does not say. */
export interface AccountFacts {
  limitUsd: number | null;
  leftUsd: number | null;
  endsAt: string | null;
}

// ───────────────────────── models ─────────────────────────

/**
 * How a JSON answer is asked for, best first. A step down happens only on an answer that says "this field is not
 * taken" before any token was written, so it costs nothing. The level that worked is remembered per model (Probe).
 * On 'json' and 'none' the schema goes into the system text.
 */
export const SCHEMA_LADDER = ['strict', 'json', 'none'] as const;
export type SchemaLevel = (typeof SCHEMA_LADDER)[number];
export type Effort = 'none' | 'minimal' | 'low' | 'medium' | 'high';

export interface ModelCaps {
  /** 'strict': the provider holds the model to a JSON schema. 'json': valid JSON, no schema. 'none': text. */
  schema: SchemaLevel;
  /** The thinking values this model takes, weakest first. Empty: there is no such field to send. */
  effort: readonly Effort[];
  canStream: boolean;
  /** false at Groq, and wherever a probe saw it fail. */
  canStreamWithSchema: boolean;
  /** null: not known. The adapter then asks nothing in advance and reads 'too-long' from the answer. */
  contextTokens: number | null;
  maxOutputTokens: number | null;
  /**
   * true: it thinks even when it is told not to, so every question needs room on top. false: a list or a test says
   * that it can stop. Left out: nobody knows.
   */
  alwaysThinks?: boolean;
  /** false: the provider's model list says this model does not take a temperature parameter. Left out: allowed or unknown. */
  takesTemperature?: boolean;
}

/** Dollars per token. */
export interface Price {
  prompt: number;
  completion: number;
}

/**
 * 'provider': the list of the provider, read with the learner's connection (OpenRouter).
 * 'bundled': our build-time copy of models.dev (MIT). A guess, and the screen says "about".
 * 'free': a local place. 'unknown': no price anywhere. NEVER shown as 0.
 */
export type PriceSource = 'provider' | 'bundled' | 'free' | 'unknown';

export interface ModelInfo {
  id: string;
  /** null: show the id in the mono face. */
  name: string | null;
  caps: ModelCaps;
  /** 'probe' wins over 'provider', which wins over 'bundled', which wins over the 'default' of the dialect. */
  capsFrom: 'probe' | 'provider' | 'bundled' | 'default';
  price: Price | null;
  priceFrom: PriceSource;
  /** Set: it knows these languages and no other. Left out: nothing says so. */
  langs?: readonly Lang[];
}

/** For a model whose price is unknown, the limit of a course counts with this. Dear on purpose. */
export const UNKNOWN_PRICE: Price = { prompt: 5 / 1e6, completion: 25 / 1e6 };
export const FREE_PRICE: Price = { prompt: 0, completion: 0 };

export function priceForLimit(info: Pick<ModelInfo, 'price' | 'priceFrom'>): Price {
  if (info.priceFrom === 'free') return FREE_PRICE;
  return info.price ?? UNKNOWN_PRICE;
}

// ───────────────────────── one question ─────────────────────────

/** 'off' means the weakest value the model takes. A model that cannot stop thinking gets room on top (THINKING_ROOM). */
export type Thinking = 'off' | 'low' | 'medium';
export const THINKING_ROOM = 2000;

/**
 * A JSON schema that every provider takes (report section 9): an object at the root, every field required,
 * additionalProperties false, null as a union, enum, anyOf below the root. Nothing of FORBIDDEN_KEYWORDS.
 */
export type PortableSchema = { type: 'object' } & JsonObject;

export const FORBIDDEN_KEYWORDS = [
  'minimum',
  'maximum',
  'exclusiveMinimum',
  'exclusiveMaximum',
  'multipleOf',
  'minLength',
  'maxLength',
  'pattern',
  'format',
  'minItems',
  'maxItems',
  'uniqueItems',
  'oneOf',
  'allOf',
  'not',
  'if',
  'nullable',
  '$ref',
] as const;

export interface JsonAsk {
  /** Letters, digits and "_" only. */
  name: string;
  schema: PortableSchema;
}

export interface AskRequest {
  /** The name of the step: "plan", "part:1.1", "tutor:talk". For the ledger and the tests. It is never sent. */
  purpose: string;
  system: string;
  messages: ChatMessage[];
  maxTokens: number;
  /** Left out: the default of the provider. Several reasoning models refuse any value. */
  temperature?: number;
  thinking: Thinking;
  /** The languages of the question and of its answer. A model that lacks one is not asked ('no-language'). */
  langs?: readonly Lang[];
  /** Set: the answer is one JSON object. The adapter walks SCHEMA_LADDER and says in the result where it ended. */
  json?: JsonAsk;
  /** Set: the answer streams. Text only, never thinking. With 'json' it streams only where the model can. */
  onDelta?: (text: string) => void;
  signal?: AbortSignal;
  /** Waits behind every request of a tap (the device engine has one queue). */
  background?: boolean;
}

export interface Usage {
  /** null: the provider did not say. */
  inputTokens: number | null;
  outputTokens: number | null;
  /** null only for 'unknown'. */
  usd: number | null;
  /** 'provider': the bill of this call (OpenRouter). 'computed': tokens times the price. */
  usdFrom: 'provider' | 'computed' | 'free' | 'unknown';
}

export const NO_USAGE: Usage = { inputTokens: null, outputTokens: null, usd: null, usdFrom: 'unknown' };

export type AskResult =
  | {
      ok: true;
      text: string;
      /** 'length': cut at maxTokens. A caller that needs a whole answer treats it as 'cut-off'. */
      finish: 'stop' | 'length';
      usage: Usage;
      /** Only for a JSON ask: how it was asked in the end. */
      schemaLevel: SchemaLevel | null;
      /** The model as the provider named it in the answer. */
      model: string;
      ms: { first: number; total: number };
    }
  | {
      ok: false;
      problem: AiProblem;
      usage: Usage;
      /** null: asking again makes no sense, or it is the caller's choice (mayHaveRun). */
      retryAfterMs: number | null;
      /** true: no answer came back, and the provider may have worked and billed. Never ask again without a tap. */
      mayHaveRun: boolean;
    };

// ───────────────────────── problems ─────────────────────────

/**
 * Why a question got no answer. A screen turns it into its own words. Mapped by status AND body, per dialect:
 * a bad key is 400 at Google and xAI.
 */
export const AI_PROBLEMS = [
  /** The role has no model, or its connection is gone. */
  'not-connected',
  /** The key was only in memory and this tab is new. */
  'needs-key',
  'key-rejected',
  'no-funds',
  'rate-limited',
  'overloaded',
  'model-not-found',
  /** The provider or the model would not answer this text. */
  'refused',
  /** Cut at the token limit where a whole answer was needed. */
  'cut-off',
  /** Not the JSON that was asked for. Set by the caller, the adapter never judges content. */
  'unreadable',
  /** The input is longer than the window of the model. */
  'too-long',
  /** The device has no network and the place is not local. */
  'offline',
  /** No answer at all: the server is off, it sends no CORS headers, or the name does not resolve. */
  'unreachable',
  /** The browser has not been allowed yet to reach the local network. A tap can ask. */
  'permission-needed',
  'permission-denied',
  /** The provider refuses and hides the reason from a browser (OpenAI). The key itself was accepted. */
  'opaque',
  /** This browser cannot use this kind of connection (Safari and a local http server). */
  'not-supported',
  /** The model does not know a language of this question, so nothing was asked. */
  'no-language',
  /** The device model is open in another tab. */
  'other-tab',
  /** The device model is not on this device. */
  'not-installed',
  /** The engine crashed, ran out of memory, or lost the graphics device. */
  'device-failed',
  /** The caller stopped it. */
  'stopped',
  'failed',
] as const;

export type AiProblem = (typeof AI_PROBLEMS)[number];

/** Problems where the request was not worked on, so asking again costs nothing. */
export const NOT_BILLED: readonly AiProblem[] = ['rate-limited', 'overloaded', 'key-rejected', 'model-not-found', 'no-funds'];

// ───────────────────────── waiting and trying again ─────────────────────────

export interface BackoffPolicy {
  /** All tries together, the first one included. */
  tries: number;
  baseMs: number;
  factor: number;
  /** Also the most that a Retry-After of the provider gets. */
  maxMs: number;
  /** 0.25: each wait is 75% to 125% of its value. */
  jitter: number;
  retryOn: readonly AiProblem[];
  /** Requests of one connection that run at the same time. */
  parallel: number;
}

/**
 * Our own, because most providers hide Retry-After from a browser (report finding 3).
 * 'unreachable' is in neither list for a paid place: a request without an answer may have run.
 */
export const BACKOFF = {
  cloud: { tries: 3, baseMs: 2000, factor: 3, maxMs: 60_000, jitter: 0.25, retryOn: ['rate-limited', 'overloaded'], parallel: 4 },
  local: { tries: 2, baseMs: 1000, factor: 2, maxMs: 10_000, jitter: 0, retryOn: ['overloaded', 'unreachable'], parallel: 1 },
} as const satisfies Record<'cloud' | 'local', BackoffPolicy>;

/** The wait before try number 'attempt' (2 is the first retry). 'random' is 0 to 1. */
export function waitBefore(policy: BackoffPolicy, opts: { attempt: number; retryAfterMs: number | null; random: number }): number {
  const own = policy.baseMs * policy.factor ** Math.max(0, opts.attempt - 2);
  const spread = 1 + policy.jitter * (2 * opts.random - 1);
  const asked = opts.retryAfterMs ?? 0;
  return Math.min(policy.maxMs, Math.max(asked, Math.round(own * spread)));
}

// ───────────────────────── checks ─────────────────────────

/** The answer to "is this key good": a read of the list of models, never a completion. It costs nothing. */
export type KeyCheck =
  | { ok: true; models: ModelInfo[]; account: AccountFacts | null }
  | { ok: false; problem: AiProblem };

/**
 * What one small real question showed about one model: "Answer with the word ok", once with a schema of one
 * field. Paid (far under a cent at a cloud), so it runs only on the tap "Test". Kept on the device per model.
 */
export type Probe = {
  at: number;
  /** null: the test did not get that far. */
  schema: SchemaLevel | null;
  streams: boolean;
  /** The model took the weakest thinking value without an error. */
  thinkingOff: boolean;
  firstMs: number | null;
  tokensPerSecond: number | null;
  problem: AiProblem | null;
};

// ───────────────────────── the port ─────────────────────────

/** What the tutor and the course maker call. Implemented by the router of the page, and by its proxy in the maker worker. */
export interface ModelPort {
  ask(ref: ModelRef, request: AskRequest): Promise<AskResult>;
  /** null: the connection is gone, or its list has no such model and no default fits. */
  info(ref: ModelRef): Promise<ModelInfo | null>;
}

/** What a new connection is made from. No key: a key goes in with giveKey, straight to the gate. */
export interface ConnectionDraft {
  provider: ProviderId;
  /** Only for the local servers and 'custom'. A fixed provider has its address in DIALECTS. */
  baseUrl?: string;
}

/** What Settings and the first-use sheets call. Page side. It never returns a key. */
export interface Connections {
  /**
   * The connections that the learner made. The device and the browser are here too when they can answer on this device,
   * with one entry each at most: so an entry of theirs does not say that the learner has done anything.
   */
  list(): Promise<ConnectionView[]>;
  /** Throws for an address that no gate may reach (see gateTargetOf in gate-rpc.ts). */
  add(draft: ConnectionDraft): Promise<ConnectionView>;
  /** The key goes IN and is checked at once. 'stay': keep it on this device. */
  giveKey(connectionId: string, key: string, opts: { stay: boolean }): Promise<KeyCheck>;
  /** OpenRouter only: the code of the sign-in with PKCE. The gate gets the key, the page never does. */
  finishSignIn(connectionId: string, answer: { code: string; verifier: string }, opts: { stay: boolean }): Promise<KeyCheck>;
  check(connectionId: string): Promise<KeyCheck>;
  /** Asks the browser for the local network permission. Call inside a tap. */
  askPermission(connectionId: string): Promise<'granted' | 'denied'>;
  test(ref: ModelRef): Promise<Probe>;
  /** Forgets the key, in memory and on the device, and every role that used the connection. */
  remove(connectionId: string): Promise<void>;
  /** Writes `aiStay`, and keeps or forgets the keys that are there. */
  setStay(stay: boolean): Promise<void>;
  roles(): Promise<Roles>;
  setRole(role: Role, ref: ModelRef | null): Promise<void>;
  /** For useSyncExternalStore. */
  subscribe(listener: () => void): () => void;
}

// ───────────────────────── dialects ─────────────────────────

/** What differs between providers of one protocol. Adding a provider is one row here and one case list in the fake. */
export interface Dialect {
  provider: ProviderId;
  protocol: Protocol;
  place: Place;
  /** null: the learner types it, or there is none. */
  baseUrl: string | null;
  auth: 'bearer' | 'x-api-key' | 'bearer-if-key' | 'none';
  /** Sent with every request. Ollama and Jan allow only Authorization and Content-Type. */
  headers: Readonly<Record<string, string>>;
  /** With the question that gets the whole list: Anthropic gives 20 names at a time, and 1000 when it is asked for them. */
  modelsPath: string | null;
  askPath: string | null;
  maxTokensField: 'max_tokens' | 'max_completion_tokens' | null;
  effortField: 'reasoning.effort' | 'reasoning_effort' | 'output_config.effort' | null;
  schemaField: 'response_format' | 'output_config.format' | 'responseConstraint' | null;
  /** Merged into the body of every question. OpenRouter: no provider that keeps prompts. */
  body: Readonly<JsonObject>;
  /** false: a failed POST shows as a network error (OpenAI). The adapter then reads the models list to tell why. */
  errorsReadable: boolean;
  /** HTTP statuses that mean "bad key" here, besides 401. */
  badKeyStatus: readonly number[];
  /** A line that the connect sheet shows before the key field. */
  warning: 'eea-paid-only' | 'needs-origin-setting' | 'needs-cors-switch' | 'languages-en-es-de' | null;
  /** Set: every model there knows these languages of ours and no other. */
  langs?: readonly Lang[];
}

const CHAT = { protocol: 'chat-completions', modelsPath: '/models', askPath: '/chat/completions', schemaField: 'response_format', headers: {}, body: {}, errorsReadable: true, badKeyStatus: [] } as const;
const LOCAL = { ...CHAT, place: 'this-computer', auth: 'bearer-if-key', maxTokensField: 'max_tokens', effortField: null } as const;

export const DIALECTS: readonly Dialect[] = [
  { provider: 'device', protocol: 'device-engine', place: 'device', baseUrl: null, auth: 'none', headers: {}, modelsPath: null, askPath: null, maxTokensField: null, effortField: null, schemaField: null, body: {}, errorsReadable: true, badKeyStatus: [], warning: null },
  { provider: 'browser', protocol: 'prompt-api', place: 'browser', baseUrl: null, auth: 'none', headers: {}, modelsPath: null, askPath: null, maxTokensField: null, effortField: null, schemaField: 'responseConstraint', body: {}, errorsReadable: true, badKeyStatus: [], warning: 'languages-en-es-de', langs: ['en', 'es', 'de'] },
  { ...CHAT, provider: 'openrouter', place: 'cloud', baseUrl: 'https://openrouter.ai/api/v1', auth: 'bearer', maxTokensField: 'max_tokens', effortField: 'reasoning.effort', body: { provider: { data_collection: 'deny' } }, warning: null },
  { provider: 'anthropic', protocol: 'anthropic-messages', place: 'cloud', baseUrl: 'https://api.anthropic.com/v1', auth: 'x-api-key', headers: { 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' }, modelsPath: '/models?limit=1000', askPath: '/messages', maxTokensField: 'max_tokens', effortField: 'output_config.effort', schemaField: 'output_config.format', body: {}, errorsReadable: true, badKeyStatus: [], warning: null },
  { ...CHAT, provider: 'openai', place: 'cloud', baseUrl: 'https://api.openai.com/v1', auth: 'bearer', maxTokensField: 'max_completion_tokens', effortField: 'reasoning_effort', errorsReadable: false, warning: null },
  { ...CHAT, provider: 'google', place: 'cloud', baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai', auth: 'bearer', maxTokensField: 'max_completion_tokens', effortField: 'reasoning_effort', badKeyStatus: [400], warning: 'eea-paid-only' },
  { ...CHAT, provider: 'mistral', place: 'cloud', baseUrl: 'https://api.mistral.ai/v1', auth: 'bearer', maxTokensField: 'max_tokens', effortField: 'reasoning_effort', warning: null },
  { ...LOCAL, provider: 'ollama', baseUrl: 'http://localhost:11434/v1', effortField: 'reasoning_effort', warning: 'needs-origin-setting' },
  { ...LOCAL, provider: 'lmstudio', baseUrl: 'http://localhost:1234/v1', warning: 'needs-cors-switch' },
  // Without the field a thinking model of llama.cpp writes for minutes and comes back empty (measured 2026-12-27).
  { ...LOCAL, provider: 'llamacpp', baseUrl: 'http://localhost:9931/v1', effortField: 'reasoning_effort', warning: null },
  { ...LOCAL, provider: 'jan', baseUrl: 'http://localhost:1337/v1', warning: null },
  { ...LOCAL, provider: 'vllm', baseUrl: 'http://localhost:8000/v1', maxTokensField: 'max_completion_tokens', warning: 'needs-origin-setting' },
  { ...CHAT, provider: 'custom', place: 'address', baseUrl: null, auth: 'bearer-if-key', maxTokensField: 'max_tokens', effortField: null, warning: null },
];

export function dialectOf(provider: ProviderId): Dialect {
  const found = DIALECTS.find((dialect) => dialect.provider === provider);
  if (found === undefined) throw new Error('No dialect for ' + provider);
  return found;
}

/** What a model can do when no list and no probe says more. A local server and an unknown address start at 'json'. */
export function defaultCaps(dialect: Dialect): ModelCaps {
  const isOpenRouterLike = dialect.place === 'cloud';
  return {
    schema: dialect.protocol === 'device-engine' ? 'none' : isOpenRouterLike || dialect.protocol === 'prompt-api' ? 'strict' : 'json',
    effort: [],
    canStream: true,
    canStreamWithSchema: dialect.protocol !== 'prompt-api',
    contextTokens: null,
    maxOutputTokens: null,
  };
}
