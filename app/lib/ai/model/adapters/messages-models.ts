/** The list of models at Anthropic. It says what each model takes, and no prices: those come from our bundled list. */
import { z } from 'zod';

import { startingCaps } from '../caps';
import type { Effort, ModelInfo } from '../port';
import { readJson } from '../schema';
import type { ModelList } from './protocol';

const sizeSchema = z.number().positive().nullish().catch(null);
const abilitySchema = z.object({ supported: z.boolean() }).nullish().catch(null);
const capabilitiesSchema = z.object({
  structured_outputs: abilitySchema,
  effort: abilitySchema,
  thinking: z.object({ types: z.object({ adaptive: abilitySchema, between_tools: abilitySchema, disabled: abilitySchema }) }).nullish().catch(null),
});
const modelSchema = z.object({
  id: z.string().min(1),
  display_name: z.string().nullish().catch(null),
  max_input_tokens: sizeSchema,
  max_tokens: sizeSchema,
  capabilities: capabilitiesSchema.nullish().catch(null),
});
const listSchema = z.object({ data: z.array(modelSchema) });

type Capabilities = z.infer<typeof capabilitiesSchema>;

/** A model of before 2026 thinks only with a budget of tokens. This app never sends one, so there it is "none" alone. */
function effortsOf({ effort, thinking }: Capabilities): readonly Effort[] {
  const types = thinking?.types;
  const canStop = types?.disabled?.supported === true || types?.between_tools?.supported === true;
  const canChoose = effort?.supported === true && types?.adaptive?.supported === true;
  return [...(canStop ? (['none'] as const) : []), ...(canChoose ? (['low', 'medium', 'high'] as const) : [])];
}

function infoOf({ id, display_name: name, max_input_tokens: contextTokens, max_tokens: maxOutputTokens, capabilities }: z.infer<typeof modelSchema>, { dialect }: ModelList): ModelInfo {
  const known = { ...startingCaps(dialect), contextTokens: contextTokens ?? null, maxOutputTokens: maxOutputTokens ?? null };
  const told = capabilities ? { schema: capabilities.structured_outputs?.supported === true ? ('strict' as const) : ('none' as const), effort: effortsOf(capabilities) } : null;
  return { id, name: name ?? null, caps: { ...known, ...told }, capsFrom: told === null ? 'default' : 'provider', price: null, priceFrom: 'unknown' };
}

export function readMessagesModels(text: string, list: ModelList): ModelInfo[] | null {
  return readJson(listSchema, text)?.data.map((model) => infoOf(model, list)) ?? null;
}
