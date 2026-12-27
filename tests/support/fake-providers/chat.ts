/**
 * A provider of chat completions that costs nothing. It writes errors in the form of the provider it stands for, and it
 * refuses what that provider refuses, so an adapter that passes here has not only been kind to itself.
 *
 * Where the forms come from: OpenRouter, OpenAI and Mistral from their documents of 2026-12-27, Google from a real
 * answer without a key, Ollama 0.33 and llama.cpp 0.3 from real servers on this computer.
 */
import { setTimeout as wait } from 'node:timers/promises';
import { z } from 'zod';

import { dialectOf, SCHEMA_LADDER, type ProviderId, type SchemaLevel } from '#app/lib/ai/model/port';
import type { OptionalField } from '#app/lib/ai/model/problems';
import { jsonValueSchema, type JsonObject, type JsonValue } from '#app/lib/json';
import { CASE_NAMES, caseOf, createStage, FAKE_USAGE, modelOf, THOUGHT, type FakeAnswer, type FakeRefusal, type FakeTrouble } from './cases';
import { GOOD_KEY, inPieces, type FakeAsked, type FakeProvider } from './fake';

const questionSchema = z.object({
  model: z.string(),
  messages: z.array(z.object({ role: z.enum(['system', 'user', 'assistant']), content: z.string() })).min(1),
  max_tokens: z.number().int().positive().optional(),
  max_completion_tokens: z.number().int().positive().optional(),
  temperature: z.number().optional(),
  stream: z.boolean().optional(),
  stream_options: z.object({ include_usage: z.boolean() }).optional(),
  reasoning: z.object({ effort: z.string() }).optional(),
  reasoning_effort: z.string().optional(),
  response_format: z
    .union([z.object({ type: z.literal('json_object') }), z.object({ type: z.literal('json_schema'), json_schema: z.object({ name: z.string().regex(/^\w+$/u), strict: z.literal(true), schema: z.record(z.string(), jsonValueSchema) }) })])
    .optional(),
});
type AskedQuestion = z.infer<typeof questionSchema>;

interface Wrong {
  status: number;
  /** The machine word, as OpenAI writes it into "code" and OpenRouter into "error_type". */
  code: string;
  message: string;
}

const TROUBLES = {
  'bad-key': { status: 401, code: 'invalid_api_key', message: 'Incorrect API key provided.' },
  'no-funds': { status: 402, code: 'payment_required', message: 'Insufficient credits.' },
  'in-flight': { status: 402, code: 'payment_required', message: 'Too much is in flight.' },
  'unknown-model': { status: 404, code: 'model_not_found', message: 'The model does not exist.' },
  'rate-limited': { status: 429, code: 'rate_limit_exceeded', message: 'Rate limit reached.' },
  overloaded: { status: 529, code: 'provider_overloaded', message: 'Overloaded.' },
  'too-long': { status: 400, code: 'context_length_exceeded', message: 'This model has a maximum context length of 10 tokens.' },
} as const satisfies Record<FakeTrouble, Wrong>;

/** What a provider says in its own way. Google writes "billing" into a rate limit. OpenAI has 429 for an empty account. */
const OWN_WORDS = {
  google: {
    'bad-key': { status: 400, code: 'INVALID_ARGUMENT', message: 'API key not valid. Please pass a valid API key.' },
    'rate-limited': { status: 429, code: 'RESOURCE_EXHAUSTED', message: 'You exceeded your current quota, please check your plan and billing details.' },
    'unknown-model': { status: 404, code: 'NOT_FOUND', message: 'models/x is not found for API version v1main.' },
    'too-long': { status: 400, code: 'INVALID_ARGUMENT', message: 'The input token count (2000000) exceeds the maximum number of tokens allowed (1048576).' },
    overloaded: { status: 503, code: 'UNAVAILABLE', message: 'The model is overloaded. Please try again later.' },
  },
  openai: { 'no-funds': { status: 429, code: 'insufficient_quota', message: 'You exceeded your current quota, please check your plan and billing details.' } },
  openrouter: { 'unknown-model': { status: 400, code: 'invalid_request', message: 'x is not a valid model ID' } },
  mistral: { 'unknown-model': { status: 400, code: 'invalid_model', message: 'Invalid model: x' } },
  llamacpp: { 'too-long': { status: 400, code: 'exceed_context_size_error', message: 'request (9010 tokens) exceeds the available context size (8192 tokens), try increasing it' } },
} as const satisfies Partial<Record<ProviderId, Partial<Record<FakeTrouble, Wrong>>>>;

function wordsFor(provider: ProviderId, trouble: FakeTrouble): Wrong {
  const own: Partial<Record<FakeTrouble, Wrong>> = Object.entries(OWN_WORDS).find(([name]) => name === provider)?.[1] ?? {};
  return own[trouble] ?? TROUBLES[trouble];
}

function errorBody(provider: ProviderId, { status, code, message }: Wrong): JsonValue {
  if (provider === 'openrouter') return { error: { code: status, message, metadata: { error_type: code } } };
  if (provider === 'google') return [{ error: { code: status, message, status: code } }];
  if (provider === 'mistral' && status === 401) return { detail: message };
  if (provider === 'mistral') return { object: 'error', message, type: code, param: null, code: '1500' };
  if (provider === 'llamacpp') return { error: { code: status, message, type: code } };
  return { error: { message, type: 'invalid_request_error', param: null, code } };
}

function levelOf({ response_format: format }: AskedQuestion): SchemaLevel {
  if (format === undefined) return 'none';
  return format.type === 'json_schema' ? 'strict' : 'json';
}

/** The field of the question that this model does not take, by the name that stands in the error. */
function refusedIn(question: AskedQuestion, refuses: readonly OptionalField[]): string | null {
  if (refuses.includes('effort') && (question.reasoning ?? question.reasoning_effort) !== undefined) return 'reasoning_effort';
  return refuses.includes('temperature') && question.temperature !== undefined ? 'temperature' : null;
}

/** What a provider refuses in every question, whatever the model. */
function ruleBroken(provider: ProviderId, question: AskedQuestion): Wrong | null {
  if (provider === 'mistral' && question.stream_options !== undefined) return { status: 422, code: 'invalid_request_error', message: 'body.stream_options: Extra inputs are not permitted' };
  if (provider === 'openai' && question.max_tokens !== undefined) return { status: 400, code: 'unsupported_parameter', message: "Unsupported parameter: 'max_tokens'." };
  if (question.stream !== true && question.stream_options !== undefined) return { status: 400, code: 'invalid_request_error', message: 'stream_options needs stream.' };
  return null;
}

const thoughtField = (provider: ProviderId): string => (provider === 'llamacpp' || provider === 'lmstudio' ? 'reasoning_content' : 'reasoning');

/** The messages of an answer, one per event of a stream. */
function messagesOf(provider: ProviderId, { text, thinks, finish }: FakeAnswer): JsonObject[] {
  const words: JsonObject[] = text.map((content) => ({ content }));
  if (finish === 'refusal') return [{ content: null, refusal: 'I will not answer this.' }];
  if (thinks === 'apart') return [{ content: null, [thoughtField(provider)]: THOUGHT }, ...words];
  if (thinks === 'in-list') return [{ content: [{ type: 'thinking', thinking: [{ type: 'text', text: THOUGHT }] }] }, ...text.map((one) => ({ content: [{ type: 'text', text: one }] }))];
  if (thinks === 'in-text') return [{ content: '<thi' }, { content: 'nk>' + THOUGHT + '</th' }, { content: 'ink>\n\n' }, ...words];
  return words;
}

function wholeMessage(provider: ProviderId, answer: FakeAnswer): JsonObject {
  const messages = messagesOf(provider, answer);
  if (answer.thinks === 'in-list') return { role: 'assistant', content: messages.flatMap(({ content }) => content ?? []) };
  return { role: 'assistant', ...Object.assign({}, ...messages), content: messages.map(({ content }) => z.string().catch('').parse(content)).join('') || null };
}

function usageOf(provider: ProviderId, { usage }: FakeAnswer): JsonObject | null {
  if (usage === 'none') return null;
  const { inputTokens, outputTokens, usd } = FAKE_USAGE;
  // Google counts its thinking in the total alone.
  const completion = provider === 'google' ? outputTokens - 5 : outputTokens;
  const tokens = { prompt_tokens: inputTokens, completion_tokens: completion, total_tokens: inputTokens + outputTokens };
  return usage === 'bill' ? { ...tokens, cost: 0.001, cost_details: { upstream_inference_cost: usd } } : tokens;
}

const FINISH = { stop: 'stop', length: 'length', refusal: 'content_filter' } as const satisfies Record<FakeAnswer['finish'], string>;
const FAILED = { error: { code: 502, message: 'Provider disconnected', metadata: { error_type: 'provider_unavailable' } } } as const;

const event = (data: JsonValue): string => 'data: ' + JSON.stringify(data) + '\n\n';

/** As OpenRouter streams: a comment while it waits, the numbers in an event of their own, and [DONE]. */
function streamOf(provider: ProviderId, question: AskedQuestion, answer: FakeAnswer): Response {
  const chunk = (delta: JsonObject, reason: string | null): JsonObject => ({ object: 'chat.completion.chunk', model: question.model, choices: [{ index: 0, delta, finish_reason: reason }] });
  const usage = usageOf(provider, answer);
  const tellsUsage = usage !== null && (question.stream_options !== undefined || provider === 'openrouter' || provider === 'mistral');
  const words = [': OPENROUTER PROCESSING\n\n', event(chunk({ role: 'assistant', content: '' }, null)), ...messagesOf(provider, answer).map((delta) => event(chunk(delta, null)))];
  const last = tellsUsage ? [event({ object: 'chat.completion.chunk', model: question.model, choices: [], usage })] : [];
  const ends = {
    whole: [event(chunk({}, FINISH[answer.finish])), ...last, 'data: [DONE]\n\n'],
    breaks: [],
    fails: [event({ ...chunk({ content: '' }, 'error'), ...FAILED })],
  } as const satisfies Record<FakeAnswer['end'], readonly string[]>;
  return new Response(inPieces([...words, ...ends[answer.end]], { breaks: answer.end === 'breaks' }), { headers: { 'Content-Type': 'text/event-stream' } });
}

function wholeOf(provider: ProviderId, question: AskedQuestion, answer: FakeAnswer): Response {
  const message = wholeMessage(provider, answer);
  if (answer.end === 'fails') return Response.json({ model: question.model, choices: [{ index: 0, message, finish_reason: 'error', ...FAILED }] });
  const usage = usageOf(provider, answer);
  const body = JSON.stringify({ object: 'chat.completion', model: question.model, choices: [{ index: 0, message, finish_reason: FINISH[answer.finish] }], ...(usage === null ? null : { usage }) });
  const half = Math.floor(body.length / 2);
  const pieces = answer.end === 'breaks' ? [body.slice(0, half)] : [body.slice(0, half), body.slice(half)];
  return new Response(inPieces(pieces, { breaks: answer.end === 'breaks' }), { headers: { 'Content-Type': 'application/json' } });
}

/** llama.cpp calls a model by the path of its file, in its list and in a question. */
const GGUF = { start: '/home/someone/', end: '.gguf' } as const;

function caseIn(provider: ProviderId, model: string): string {
  if (provider !== 'llamacpp' || !model.startsWith(GGUF.start) || !model.endsWith(GGUF.end)) return model;
  return model.slice(GGUF.start.length, -GGUF.end.length);
}

/** What a list says about each model. OpenRouter says the most, Mistral the window, the others the name. */
function listed(provider: ProviderId, id: string): JsonObject {
  if (provider === 'openrouter') {
    return {
      id,
      name: 'Fake: ' + id,
      context_length: 100_000,
      top_provider: { context_length: 90_000, max_completion_tokens: 8000 },
      pricing: { prompt: '0.000001', completion: '0.000004' },
      supported_parameters: id === 'case:no-temperature'
        ? ['max_tokens', 'reasoning', 'response_format', 'structured_outputs']
        : ['max_tokens', 'reasoning', 'response_format', 'structured_outputs', 'temperature'],
      reasoning: { mandatory: true, supported_efforts: ['max', 'high', 'medium', 'low'] },
    };
  }
  if (provider === 'mistral') return { id, name: id, max_context_length: 100_000, capabilities: { completion_chat: !id.includes('embed') } };
  if (provider === 'google') return { id: 'models/' + id, object: 'model', owned_by: 'google' };
  if (provider === 'llamacpp') return { id: GGUF.start + id.replace('case:', '') + GGUF.end, object: 'model', meta: { n_ctx: 8192 } };
  return { id, object: 'model' };
}

/** 'provider': the one it stands for. Its errors, its list and its rules are those. */
export function createFakeChat(provider: ProviderId): FakeProvider {
  const dialect = dialectOf(provider);
  const nextAct = createStage();
  const asked: FakeAsked[] = [];

  const wrong = (one: Wrong, retryAfterS: number | null = null): Response =>
    Response.json(errorBody(provider, one), { status: one.status, headers: retryAfterS === null ? {} : { 'Retry-After': String(retryAfterS) } });
  const inTrouble = ({ trouble, retryAfterS }: FakeRefusal): Response => wrong(wordsFor(provider, trouble), retryAfterS);
  const hasGoodKey = (request: Request): boolean => dialect.auth === 'bearer-if-key' || request.headers.get('Authorization') === 'Bearer ' + GOOD_KEY;

  async function answerQuestion(body: JsonObject | null): Promise<Response> {
    const read = questionSchema.safeParse(body);
    if (!read.success) return wrong({ status: 400, code: 'invalid_request_error', message: z.prettifyError(read.error) });
    const question = read.data;
    const broken = ruleBroken(provider, question);
    if (broken !== null) return wrong(broken);
    const scene = caseOf(caseIn(provider, question.model));
    if (scene === null) return inTrouble({ trouble: 'unknown-model', retryAfterS: null });
    const field = refusedIn(question, scene.refuses);
    if (field !== null) return wrong({ status: 400, code: 'unsupported_parameter', message: `Unsupported parameter: '${field}' is not supported with this model.` });
    if (SCHEMA_LADDER.indexOf(levelOf(question)) < SCHEMA_LADDER.indexOf(scene.takes)) return wrong({ status: 400, code: 'invalid_request_error', message: 'This response_format type is unavailable now' });
    const act = nextAct(question.model, scene);
    if ('trouble' in act) return inTrouble(act);
    await wait(act.waitMs, null, { ref: false });
    return question.stream === true ? streamOf(provider, question, act) : wholeOf(provider, question, act);
  }

  return {
    asked,
    async answer(request) {
      const path = new URL(request.url).pathname;
      const body = request.method === 'POST' ? z.record(z.string(), jsonValueSchema).parse(await request.json()) : null;
      asked.push({ method: request.method, path, headers: request.headers, body });
      if (request.method === 'GET' && path.endsWith('/models')) {
        // The list of OpenRouter is open to everyone.
        if (provider !== 'openrouter' && !hasGoodKey(request)) return inTrouble({ trouble: 'bad-key', retryAfterS: null });
        return Response.json({ object: 'list', data: [...CASE_NAMES.map(modelOf), 'case:text-embed'].map((id) => listed(provider, id)) });
      }
      if (!hasGoodKey(request)) return inTrouble({ trouble: 'bad-key', retryAfterS: null });
      if (request.method === 'GET' && path.endsWith('/key') && provider === 'openrouter') return Response.json({ data: { limit: 5, limit_remaining: 4.5, expires_at: '2027-01-26T00:00:00Z' } });
      if (request.method === 'POST' && path.endsWith('/chat/completions')) return answerQuestion(body);
      return wrong({ status: 404, code: 'not_found', message: 'Not found.' });
    },
  };
}
