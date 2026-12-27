/**
 * The list of models at a server of chat completions. OpenRouter says the most in it: prices, windows, and what each
 * model takes. OpenAI and most local servers say names. Whatever is missing stays null, and caps.ts fills it.
 */
import { z } from 'zod';

import { startingCaps } from '../caps';
import { isLocal, type Dialect, type Effort, type ModelCaps, type ModelInfo, type Price, type SchemaLevel } from '../port';
import { readJson } from '../schema';
import type { ModelList } from './protocol';

const sizeSchema = z.number().positive().nullish().catch(null);
const modelSchema = z.object({
  id: z.string().min(1),
  name: z.string().nullish().catch(null),
  display_name: z.string().nullish().catch(null),
  /** The window, under the name that each server gives it: OpenRouter and Together, vLLM, Groq, Mistral. */
  context_length: sizeSchema,
  max_model_len: sizeSchema,
  context_window: sizeSchema,
  max_context_length: sizeSchema,
  /** llama.cpp. */
  meta: z.object({ n_ctx: sizeSchema }).nullish().catch(null),
  max_completion_tokens: sizeSchema,
  top_provider: z.object({ context_length: sizeSchema, max_completion_tokens: sizeSchema }).nullish().catch(null),
  pricing: z.object({ prompt: z.coerce.number(), completion: z.coerce.number() }).nullish().catch(null),
  supported_parameters: z.array(z.string()).nullish().catch(null),
  reasoning: z.object({ mandatory: z.boolean().nullish(), supported_efforts: z.array(z.string()).nullish() }).nullish().catch(null),
  /** Mistral. */
  capabilities: z.object({ completion_chat: z.boolean().nullish() }).nullish().catch(null),
});
const listSchema = z.array(modelSchema);
/** Together sends the bare list. */
const modelsSchema = z.union([z.object({ data: listSchema }).transform(({ data }) => data), listSchema]);

type ListedModel = z.infer<typeof modelSchema>;

/** The weakest first. */
const EFFORTS: readonly Effort[] = ['none', 'minimal', 'low', 'medium', 'high'];

/** OpenAI and Ollama list everything that they serve, and only the name tells what cannot answer a question. */
const NOT_A_WRITER = /embed|whisper|\btts\b|-tts|transcribe|moderation|dall-e|\bimage\b|-image|realtime|-audio|\bsora\b|rerank|babbage|davinci/iu;

function canAnswer({ id, capabilities }: ListedModel): boolean {
  // A model of ":batch" answers hours later.
  return capabilities?.completion_chat !== false && !id.endsWith(':batch') && !NOT_A_WRITER.test(id);
}

function schemaOf(parameters: readonly string[]): SchemaLevel {
  if (parameters.includes('structured_outputs')) return 'strict';
  return parameters.includes('response_format') ? 'json' : 'none';
}

function effortsOf({ reasoning, supported_parameters: parameters }: ListedModel): readonly Effort[] {
  if (!parameters?.includes('reasoning')) return [];
  const listed = reasoning?.supported_efforts;
  if (listed) return EFFORTS.filter((effort) => listed.includes(effort));
  // No list of values: OpenRouter then turns a value into a number of tokens, and "none" works unless it must think.
  return reasoning?.mandatory === false ? ['none', 'low', 'medium', 'high'] : [];
}

/** Without a list of values a model that takes "reasoning" can still say that it must. */
function alwaysThinks(model: ListedModel): boolean {
  if (model.reasoning?.mandatory === true) return true;
  const efforts = effortsOf(model);
  return efforts.length > 0 && !efforts.includes('none');
}

function capsOf(model: ListedModel, dialect: Dialect): ModelCaps {
  const parameters = model.supported_parameters;
  const known = startingCaps(dialect);
  const sizes = {
    contextTokens: model.top_provider?.context_length ?? model.context_length ?? model.max_model_len ?? model.context_window ?? model.max_context_length ?? model.meta?.n_ctx ?? null,
    maxOutputTokens: model.top_provider?.max_completion_tokens ?? model.max_completion_tokens ?? null,
  };
  if (!parameters) return { ...known, ...sizes };
  return {
    ...known,
    ...sizes,
    schema: schemaOf(parameters),
    effort: effortsOf(model),
    alwaysThinks: alwaysThinks(model),
    ...(parameters.includes('temperature') ? null : { takesTemperature: false }),
  };
}

/** Below zero: the price follows the model that a router picks, so nobody knows it before. */
function priceOf({ pricing }: ListedModel): Price | null {
  if (!pricing || !(pricing.prompt >= 0) || !(pricing.completion >= 0)) return null;
  return { prompt: pricing.prompt, completion: pricing.completion };
}

/** llama.cpp names a model by the path of its file, and a path tells the name of the person at this computer. */
const MODEL_FILE = /([^/\\]+)\.gguf$/iu;

function nameOf({ id, name, display_name: displayName }: ListedModel): string | null {
  const found = displayName ?? name ?? MODEL_FILE.exec(id)?.[1] ?? null;
  return found === id ? null : found;
}

function infoOf(model: ListedModel, { dialect, place }: ModelList): ModelInfo {
  const price = priceOf(model);
  const caps = capsOf(model, dialect);
  return {
    // Google lists "models/gemini-x" and takes "gemini-x", the name that every other list has.
    id: model.id.replace(/^models\//u, ''),
    name: nameOf(model),
    caps,
    // The others tell the sizes at most, and not how a model takes a question.
    capsFrom: model.supported_parameters ? 'provider' : 'default',
    price: isLocal(place) ? null : price,
    priceFrom: priceSource({ place, price }),
  };
}

function priceSource({ place, price }: { place: ModelList['place']; price: Price | null }): ModelInfo['priceFrom'] {
  if (isLocal(place)) return 'free';
  return price === null ? 'unknown' : 'provider';
}

export function readChatModels(text: string, list: ModelList): ModelInfo[] | null {
  const models = readJson(modelsSchema, text);
  return models === null ? null : models.filter(canAnswer).map((model) => infoOf(model, list));
}
