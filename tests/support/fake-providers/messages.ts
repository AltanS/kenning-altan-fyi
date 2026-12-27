/**
 * Anthropic without Anthropic. It takes the fields that the real one takes and refuses every other, with its own words.
 * From its documents of 2026-12-27.
 */
import { setTimeout as wait } from 'node:timers/promises';
import { z } from 'zod';

import type { OptionalField } from '#app/lib/ai/model/problems';
import { jsonValueSchema, type JsonObject } from '#app/lib/json';
import { CASE_NAMES, caseOf, createStage, FAKE_USAGE, modelOf, THOUGHT, type FakeAnswer, type FakeRefusal, type FakeTrouble } from './cases';
import { GOOD_KEY, inPieces, type FakeAsked, type FakeProvider } from './fake';

const questionSchema = z.strictObject({
  model: z.string(),
  max_tokens: z.number().int().positive(),
  system: z.string().min(1).optional(),
  messages: z.array(z.strictObject({ role: z.enum(['user', 'assistant']), content: z.string().min(1) })).min(1),
  stream: z.boolean().optional(),
  thinking: z.strictObject({ type: z.enum(['adaptive', 'disabled', 'between_tools']) }).optional(),
  output_config: z
    .strictObject({
      effort: z.enum(['low', 'medium', 'high', 'xhigh', 'max']).optional(),
      format: z.strictObject({ type: z.literal('json_schema'), schema: z.record(z.string(), jsonValueSchema) }).optional(),
    })
    .optional(),
});
type AskedQuestion = z.infer<typeof questionSchema>;

interface Wrong {
  status: number;
  type: string;
  message: string;
  /** The finer word that some errors have. */
  code?: string;
}

const TROUBLES = {
  'bad-key': { status: 401, type: 'authentication_error', message: 'invalid x-api-key' },
  'no-funds': { status: 400, type: 'invalid_request_error', message: 'Your credit balance is too low to access the Anthropic API. Please go to Plans & Billing to upgrade or purchase credits.' },
  'in-flight': { status: 429, type: 'rate_limit_error', message: 'Your usage grows too fast.', code: 'ramp_limit_exceeded' },
  'unknown-model': { status: 404, type: 'not_found_error', message: 'model: x' },
  'rate-limited': { status: 429, type: 'rate_limit_error', message: 'This request would exceed the rate limit of your organization.' },
  overloaded: { status: 529, type: 'overloaded_error', message: 'Overloaded' },
  'too-long': { status: 400, type: 'invalid_request_error', message: 'prompt is too long: 1200000 tokens > 1000000 maximum' },
} as const satisfies Record<FakeTrouble, Wrong>;

function errorBody({ type, message, code }: Wrong): JsonObject {
  return { type: 'error', error: { type, message, ...(code === undefined ? null : { details: { error_code: code } }) }, request_id: 'req_fake' };
}

/** Its own rules, whatever the model. */
function ruleBroken(request: Request): Wrong | null {
  if (request.headers.get('anthropic-version') === null) return { status: 400, type: 'invalid_request_error', message: 'anthropic-version: header is required' };
  if (request.headers.get('anthropic-dangerous-direct-browser-access') === 'true') return null;
  return { status: 401, type: 'authentication_error', message: "CORS requests must set 'anthropic-dangerous-direct-browser-access' header" };
}

function refusedIn({ thinking, output_config: output }: AskedQuestion, refuses: readonly OptionalField[]): string | null {
  if (!refuses.includes('effort')) return null;
  if (output?.effort !== undefined) return 'This model does not support the effort parameter.';
  return thinking === undefined ? null : `"thinking.type.${thinking.type}" is not supported for this model.`;
}

const FINISH = { stop: 'end_turn', length: 'max_tokens', refusal: 'refusal' } as const satisfies Record<FakeAnswer['finish'], string>;

interface Block {
  /** As it stands in a whole answer. */
  whole: JsonObject;
  /** As a stream begins it, and what the stream then adds. */
  start: JsonObject;
  deltas: JsonObject[];
}

/** The parts of an answer. A thought comes without its text, as every model of today sends it, or with a summary. */
function blocksOf({ text, thinks, finish }: FakeAnswer): Block[] {
  if (finish === 'refusal') return [];
  const pieces = [...(thinks === 'in-text' ? ['<thi', 'nk>' + THOUGHT + '</th', 'ink>\n\n'] : []), ...text];
  const words: Block = { whole: { type: 'text', text: pieces.join('') }, start: { type: 'text', text: '' }, deltas: pieces.map((one) => ({ type: 'text_delta', text: one })) };
  if (thinks !== 'apart' && thinks !== 'in-list') return [words];
  const signature = 'c2ln';
  const summary = thinks === 'in-list' ? THOUGHT : '';
  const thought: Block = {
    whole: { type: 'thinking', thinking: summary, signature },
    start: { type: 'thinking', thinking: '', signature: '' },
    deltas: [...(summary === '' ? [] : [{ type: 'thinking_delta', thinking: summary }]), { type: 'signature_delta', signature }],
  };
  return [thought, words];
}

/** Read from a cache or not, it is all on the bill. */
function usageOf({ usage }: FakeAnswer): JsonObject | null {
  if (usage === 'none') return null;
  const { inputTokens, outputTokens, usd } = FAKE_USAGE;
  const tokens = { input_tokens: inputTokens - 30, cache_creation_input_tokens: 10, cache_read_input_tokens: 20, output_tokens: outputTokens };
  return usage === 'bill' ? { ...tokens, cost: usd } : tokens;
}

function wholeOf(model: string, answer: FakeAnswer): JsonObject {
  return { id: 'msg_fake', type: 'message', role: 'assistant', model, content: blocksOf(answer).map(({ whole }) => whole), stop_reason: FINISH[answer.finish], stop_sequence: null, usage: usageOf(answer) };
}

const event = (data: JsonObject & { type: string }): string => `event: ${data.type}\ndata: ${JSON.stringify(data)}\n\n`;

function streamOf(model: string, answer: FakeAnswer): Response {
  const usage = usageOf(answer);
  const start = { ...wholeOf(model, answer), content: [], stop_reason: null, usage: usage === null ? null : { ...usage, output_tokens: 1 } };
  const parts = blocksOf(answer).flatMap((block, index) => {
    const deltas = block.deltas.map((delta) => event({ type: 'content_block_delta', index, delta }));
    return [event({ type: 'content_block_start', index, content_block: block.start }), event({ type: 'ping' })].concat(deltas, event({ type: 'content_block_stop', index }));
  });
  const ends = {
    whole: [event({ type: 'message_delta', delta: { stop_reason: FINISH[answer.finish], stop_sequence: null }, usage }), event({ type: 'message_stop' })],
    breaks: [],
    fails: [event({ ...errorBody(TROUBLES.overloaded), type: 'error' })],
  } as const satisfies Record<FakeAnswer['end'], readonly string[]>;
  return new Response(inPieces([event({ type: 'message_start', message: start }), ...parts, ...ends[answer.end]], { breaks: answer.end === 'breaks' }), { headers: { 'Content-Type': 'text/event-stream; charset=utf-8' } });
}

const can = (supported: boolean): JsonObject => ({ supported });
const EFFORT = { supported: true, low: can(true), medium: can(true), high: can(true), max: can(true) };

/** Three kinds of today: one that can stop thinking, one that stops in its own way, and one that cannot. */
function listed(id: string, index: number): JsonObject {
  const kind = index % 3;
  return {
    type: 'model',
    id,
    display_name: 'Fake ' + id,
    max_input_tokens: 1_000_000,
    max_tokens: 128_000,
    capabilities: {
      structured_outputs: can(true),
      effort: EFFORT,
      thinking: { supported: true, types: { adaptive: can(true), between_tools: can(kind === 1), disabled: can(kind === 0), enabled: can(false) } },
    },
  };
}

export function createFakeMessages(): FakeProvider {
  const nextAct = createStage();
  const asked: FakeAsked[] = [];

  const wrong = (one: Wrong, retryAfterS: number | null = null): Response => Response.json(errorBody(one), { status: one.status, headers: retryAfterS === null ? {} : { 'Retry-After': String(retryAfterS) } });
  const inTrouble = ({ trouble, retryAfterS }: FakeRefusal): Response => wrong(TROUBLES[trouble], retryAfterS);

  async function answerQuestion(body: JsonObject | null): Promise<Response> {
    const read = questionSchema.safeParse(body);
    if (!read.success) return wrong({ status: 400, type: 'invalid_request_error', message: z.prettifyError(read.error) });
    const question = read.data;
    const scene = caseOf(question.model);
    if (scene === null) return inTrouble({ trouble: 'unknown-model', retryAfterS: null });
    const refused = refusedIn(question, scene.refuses);
    if (refused !== null) return wrong({ status: 400, type: 'invalid_request_error', message: refused });
    if (question.output_config?.format !== undefined && scene.takes !== 'strict') return wrong({ status: 400, type: 'invalid_request_error', message: 'Schema is too complex for compilation.' });
    const act = nextAct(question.model, scene);
    if ('trouble' in act) return inTrouble(act);
    await wait(act.waitMs, null, { ref: false });
    if (question.stream === true) return streamOf(question.model, act);
    // Without a stream there is no answer yet that an error could stand in, so it is a status.
    if (act.end === 'fails') return inTrouble({ trouble: 'overloaded', retryAfterS: null });
    const whole = JSON.stringify(wholeOf(question.model, act));
    const pieces = act.end === 'breaks' ? [whole.slice(0, whole.length / 2)] : [whole];
    return new Response(inPieces(pieces, { breaks: act.end === 'breaks' }), { headers: { 'Content-Type': 'application/json' } });
  }

  return {
    asked,
    async answer(request) {
      const path = new URL(request.url).pathname;
      const body = request.method === 'POST' ? z.record(z.string(), jsonValueSchema).parse(await request.json()) : null;
      asked.push({ method: request.method, path, headers: request.headers, body });
      const broken = ruleBroken(request);
      if (broken !== null) return wrong(broken);
      if (request.headers.get('x-api-key') !== GOOD_KEY) return inTrouble({ trouble: 'bad-key', retryAfterS: null });
      if (request.method === 'POST' && path.endsWith('/messages')) return answerQuestion(body);
      if (request.method !== 'GET' || !path.endsWith('/models')) return wrong({ status: 404, type: 'not_found_error', message: 'Not Found' });
      const most = Number(new URL(request.url).searchParams.get('limit') ?? 20);
      const all = CASE_NAMES.map(modelOf).map(listed);
      return Response.json({ data: all.slice(0, most), has_more: all.length > most, first_id: null, last_id: null });
    },
  };
}
