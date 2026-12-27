/**
 * The protocol "chat completions": OpenRouter, OpenAI, Google, Mistral, every local server and every typed address.
 * What differs between them is in their Dialect. The few exceptions that a Dialect cannot say stand here by name.
 */
import { z } from 'zod';

import { jsonValueSchema, type JsonObject } from '#app/lib/json';
import { SCHEMA_LADDER, type AskRequest, type Dialect, type Effort, type ProviderId, type SchemaLevel } from '../port';
import { complaintInside } from '../problems';
import { isJsonObject, readJson, schemaName } from '../schema';
import { readChatModels } from './chat-models';
import { NOTHING, type Piece, type WireProtocol, type Writing } from './protocol';

// ───────────────────────── the question ─────────────────────────

/** They send the numbers without being asked, and Mistral refuses a field that it does not know. */
const TELLS_USAGE_UNASKED: ReadonlySet<ProviderId> = new Set<ProviderId>(['openrouter', 'mistral']);

function addEffort(body: JsonObject, { field, effort }: { field: Dialect['effortField']; effort: Effort | null }): void {
  if (effort === null) return;
  if (field === 'reasoning.effort') body['reasoning'] = { effort };
  if (field === 'reasoning_effort') body['reasoning_effort'] = effort;
}

function addFormat(body: JsonObject, { request, level }: { request: AskRequest; level: SchemaLevel | null }): void {
  if (request.json === undefined) return;
  const { schema } = request.json;
  if (level === 'json') body['response_format'] = { type: 'json_object' };
  if (level === 'strict') body['response_format'] = { type: 'json_schema', json_schema: { name: schemaName(request.json.name), strict: true, schema } };
}

function bodyOf({ dialect, model, request, level, system, effort, maxTokens, temperature, isStream, asksUsage }: Writing): JsonObject {
  const body: JsonObject = {
    ...dialect.body,
    model,
    messages: [{ role: 'system', content: system }, ...request.messages.map(({ role, content }) => ({ role, content }))],
  };
  if (dialect.maxTokensField !== null) body[dialect.maxTokensField] = maxTokens;
  if (temperature !== null) body['temperature'] = temperature;
  if (isStream) body['stream'] = true;
  if (isStream && asksUsage && !TELLS_USAGE_UNASKED.has(dialect.provider)) body['stream_options'] = { include_usage: true };
  addEffort(body, { field: dialect.effortField, effort });
  addFormat(body, { request, level });
  // Without this, OpenRouter may choose a provider that drops the schema and says nothing.
  if (dialect.provider === 'openrouter' && level === 'strict' && isJsonObject(body['provider'])) body['provider'] = { ...body['provider'], require_parameters: true };
  return body;
}

// ───────────────────────── the answer ─────────────────────────

const countSchema = z.number().nullish().catch(null);
const usageSchema = z.object({
  prompt_tokens: countSchema,
  completion_tokens: countSchema,
  total_tokens: countSchema,
  cost: countSchema,
  cost_details: z.object({ upstream_inference_cost: countSchema }).nullish().catch(null),
});
const messageSchema = z.object({
  /** Mistral sends a list when the model thinks: parts of "thinking" and parts of "text". */
  content: z.union([z.string(), z.array(z.object({ type: z.string(), text: z.string().nullish().catch(null) }))]).nullish(),
  refusal: z.string().nullish(),
  reasoning: z.string().nullish().catch(null),
  reasoning_content: z.string().nullish().catch(null),
});
/** A whole answer has "message" where an event of a stream has "delta". Everything else is the same. */
const replySchema = z.object({
  error: jsonValueSchema.nullish(),
  model: z.string().nullish(),
  usage: usageSchema.nullish().catch(null),
  choices: z
    .array(z.object({ error: jsonValueSchema.nullish(), finish_reason: z.string().nullish(), message: messageSchema.nullish(), delta: messageSchema.nullish() }))
    .nullish(),
});

type Usage = z.infer<typeof usageSchema>;
type Message = z.infer<typeof messageSchema>;

function finishOf(reason: string | null | undefined): Piece['finish'] {
  if (!reason) return null;
  if (reason === 'error') return 'failed';
  if (reason === 'length' || reason === 'model_length') return 'length';
  // Google adds the cause: "content_filter: RECITATION".
  return reason.startsWith('content_filter') ? 'refused' : 'stop';
}

/** What the model wrote, thinking included. Google leaves its thinking out of completion_tokens and in the total. */
function outputTokensOf({ prompt_tokens: input, completion_tokens: output, total_tokens: total }: Usage): number | null {
  if (output === null || output === undefined) return null;
  return Math.max(output, (total ?? 0) - (input ?? 0));
}

/** With a key of the learner behind OpenRouter, "cost" is only the fee. The dearer of the two is the bill. */
function billOf({ cost, cost_details: details }: Usage): number | null {
  const bills = [cost, details?.upstream_inference_cost].filter((usd) => usd !== null && usd !== undefined);
  return bills.length === 0 ? null : Math.max(...bills);
}

function wordsOf({ content }: Message): string {
  if (!Array.isArray(content)) return content ?? '';
  return content.flatMap((part) => (part.type === 'text' ? [part.text ?? ''] : [])).join('');
}

function thinksIn({ content, reasoning, reasoning_content: reasoningContent }: Message): boolean {
  return Boolean(reasoning) || Boolean(reasoningContent) || (Array.isArray(content) && content.some((part) => part.type === 'thinking'));
}

function readPiece(data: string): Piece | null {
  if (data === '[DONE]') return { ...NOTHING, isEnd: true };
  const reply = readJson(replySchema, data);
  if (reply === null) return null;
  const choice = reply.choices?.[0];
  const message = choice?.message ?? choice?.delta ?? {};
  const error = reply.error ?? choice?.error ?? null;
  const usage = reply.usage ?? null;
  return {
    words: wordsOf(message),
    isThinking: thinksIn(message),
    finish: message.refusal ? 'refused' : finishOf(choice?.finish_reason),
    complaint: error === null ? null : complaintInside(error),
    isEnd: false,
    model: reply.model ?? null,
    inputTokens: usage?.prompt_tokens ?? null,
    outputTokens: usage === null ? null : outputTokensOf(usage),
    usd: usage === null ? null : billOf(usage),
  };
}

export const CHAT_COMPLETIONS: WireProtocol = { levels: SCHEMA_LADDER, bodyOf, readPiece, readModels: readChatModels };
