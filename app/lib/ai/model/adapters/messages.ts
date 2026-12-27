/**
 * The protocol "Messages" of Anthropic. OpenRouter speaks it too, at another address, and there scripts/ai/live-check.ts
 * tries this file with real models.
 *
 * What is different from chat completions:
 *   - The system text is a field, and the limit of tokens is a must.
 *   - JSON is asked for with a schema or not at all. There is no "some JSON".
 *   - Most models of today think unless they are told not to, and three families cannot stop. Those get effort "low".
 *   - No model of today takes a temperature, so none is sent.
 *
 * From the documents of Anthropic, read on 2026-12-27.
 */
import { z } from 'zod';

import { jsonValueSchema, type JsonObject } from '#app/lib/json';
import type { Effort } from '../port';
import { complaintInside } from '../problems';
import { readJson } from '../schema';
import { readMessagesModels } from './messages-models';
import { NOTHING, type Piece, type WireProtocol, type Writing } from './protocol';

// ───────────────────────── the question ─────────────────────────

/** This one refuses "disabled", and it alone takes "between_tools", which without tools is no thinking at all. */
const STOPS_BETWEEN_TOOLS = /claude-sonnet-5[-.]5/u;

function thinkingOf(effort: Effort, model: string): string {
  if (effort !== 'none') return 'adaptive';
  return STOPS_BETWEEN_TOOLS.test(model) ? 'between_tools' : 'disabled';
}

function bodyOf({ dialect, model, request, level, system, effort, maxTokens, isStream }: Writing): JsonObject {
  const body: JsonObject = {
    ...dialect.body,
    model,
    max_tokens: maxTokens,
    messages: request.messages.map(({ role, content }) => ({ role, content })),
  };
  // An empty text is refused.
  if (system !== '') body['system'] = system;
  if (isStream) body['stream'] = true;
  if (effort !== null) body['thinking'] = { type: thinkingOf(effort, model) };
  const output: JsonObject = {};
  if (effort !== null && effort !== 'none') output['effort'] = effort;
  if (request.json !== undefined && level === 'strict') output['format'] = { type: 'json_schema', schema: request.json.schema };
  if (Object.keys(output).length > 0) body['output_config'] = output;
  return body;
}

// ───────────────────────── the answer ─────────────────────────

const countSchema = z.number().nullish().catch(null);
const usageSchema = z
  .object({
    input_tokens: countSchema,
    cache_creation_input_tokens: countSchema,
    cache_read_input_tokens: countSchema,
    output_tokens: countSchema,
    /** Only OpenRouter: the bill in dollars. */
    cost: countSchema,
  })
  .nullish()
  .catch(null);
const blockSchema = z.object({ type: z.string(), text: z.string().nullish().catch(null) });

const messageSchema = z.object({ model: z.string().nullish(), content: z.array(blockSchema), stop_reason: z.string().nullish(), usage: usageSchema });
const wholeSchema = messageSchema.extend({ type: z.literal('message') });
const eventSchema = z.discriminatedUnion('type', [
  wholeSchema,
  z.object({ type: z.literal('message_start'), message: messageSchema }),
  z.object({ type: z.literal('content_block_start'), content_block: blockSchema }),
  z.object({ type: z.literal('content_block_delta'), delta: blockSchema }),
  z.object({ type: z.literal('message_delta'), delta: z.object({ stop_reason: z.string().nullish() }), usage: usageSchema }),
  z.object({ type: z.literal('message_stop') }),
  z.object({ type: z.literal('error'), error: jsonValueSchema }),
]);
/** "ping", the end of a block, and whatever they add: a reader has to let pass what it does not know. */
const unknownSchema = z.object({ type: z.string() });

type Usage = z.infer<typeof usageSchema>;
type Block = z.infer<typeof blockSchema>;

function finishOf(reason: string | null | undefined): Piece['finish'] {
  if (!reason) return null;
  if (reason === 'max_tokens' || reason === 'model_context_window_exceeded') return 'length';
  // "schema_enforcement_failed" is on the bill, so it is an answer that the caller finds unreadable, and no failure.
  return reason === 'refusal' ? 'refused' : 'stop';
}

/** What was read from a cache or written into it stands apart, and it is on the bill too. */
function inputTokensOf(usage: Usage): number | null {
  const fresh = usage?.input_tokens ?? null;
  if (fresh === null) return null;
  return fresh + (usage?.cache_creation_input_tokens ?? 0) + (usage?.cache_read_input_tokens ?? 0);
}

const isText = ({ type }: Block): boolean => type === 'text' || type === 'text_delta';
const isThought = ({ type }: Block): boolean => /thinking|signature/u.test(type);

function pieceOfBlock(block: Block): Piece {
  return { ...NOTHING, words: isText(block) ? (block.text ?? '') : '', isThinking: isThought(block) };
}

function pieceOfMessage({ model, content, stop_reason: reason, usage }: z.infer<typeof messageSchema>): Piece {
  return {
    ...NOTHING,
    words: content.filter(isText).map(({ text }) => text ?? '').join(''),
    isThinking: content.some(isThought),
    finish: finishOf(reason),
    model: model ?? null,
    inputTokens: inputTokensOf(usage),
    outputTokens: usage?.output_tokens ?? null,
    usd: usage?.cost ?? null,
  };
}

function readPiece(data: string): Piece | null {
  const event = readJson(eventSchema, data);
  if (event === null) return readJson(unknownSchema, data) === null ? null : NOTHING;
  switch (event.type) {
    case 'message':
      return { ...pieceOfMessage(event), isEnd: true };
    case 'message_start':
      // The count of the answer begins here with a token or two, and an answer that breaks off would keep that number.
      return { ...pieceOfMessage(event.message), outputTokens: null };
    case 'content_block_start':
      return pieceOfBlock(event.content_block);
    case 'content_block_delta':
      return pieceOfBlock(event.delta);
    case 'message_delta':
      return { ...NOTHING, finish: finishOf(event.delta.stop_reason), inputTokens: inputTokensOf(event.usage), outputTokens: event.usage?.output_tokens ?? null, usd: event.usage?.cost ?? null };
    case 'message_stop':
      return { ...NOTHING, isEnd: true };
    case 'error':
      return { ...NOTHING, complaint: complaintInside(event.error) };
  }
}

export const MESSAGES: WireProtocol = { levels: ['strict', 'none'], bodyOf, readPiece, readModels: readMessagesModels };
