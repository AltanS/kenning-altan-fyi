/** Which model the tutor has on this device. It reads values and the list of the port, and asks no model. */
import type { Connection, ModelPort } from '#app/lib/ai/model/port';
import { rowOf } from '#app/lib/ai/tutor/ask-table';
import type { TutorModel } from '#app/lib/ai/tutor/contracts';
import type { Kv } from '#app/lib/store/ports';

export interface TutorModelDeps {
  kv: Pick<Kv, 'get'>;
  port: Pick<ModelPort, 'info'>;
}

const PROVIDER_NAMES = {
  openrouter: 'OpenRouter',
  anthropic: 'Anthropic',
  openai: 'OpenAI',
  google: 'Google',
  mistral: 'Mistral',
  ollama: 'Ollama',
  lmstudio: 'LM Studio',
  llamacpp: 'llama.cpp',
  jan: 'Jan',
  vllm: 'vLLM',
} as const;

/** OpenRouter passes a question on to the maker of the model, so the words go to both. */
const MAKERS = new Map([
  ['anthropic', 'Anthropic'],
  ['openai', 'OpenAI'],
  ['google', 'Google'],
  ['mistralai', 'Mistral'],
  ['meta-llama', 'Meta'],
  ['qwen', 'Alibaba'],
  ['deepseek', 'DeepSeek'],
  ['x-ai', 'xAI'],
  ['cohere', 'Cohere'],
]);

/** Whom the words go to, as the sentence over the field names it. null where they stay on the device. */
export function whomOf({ place, provider, baseUrl, label }: Connection, model: string): string | null {
  if (place === 'device' || place === 'browser') return null;
  // A typed address is its host: what stands behind it is not known.
  if (provider === 'custom' || provider === 'device' || provider === 'browser' || place === 'home-network' || place === 'address') {
    return baseUrl === null ? label : new URL(baseUrl).host;
  }
  const maker = provider === 'openrouter' ? MAKERS.get(model.split('/')[0] ?? '') : undefined;
  return maker === undefined ? PROVIDER_NAMES[provider] : PROVIDER_NAMES[provider] + ' and ' + maker;
}

export async function readTutorModel({ kv, port }: TutorModelDeps): Promise<TutorModel | null> {
  const ref = (await kv.get('aiRoles'))?.tutor ?? null;
  if (ref === null) return null;
  const connection = (await kv.get('aiConnections'))?.find(({ id }) => id === ref.connectionId);
  if (connection === undefined) return null;
  // Only the name comes from the list. A model file that is still on its way is in no list, and it is still the tutor.
  const info = await port.info(ref);
  const { place, provider } = connection;
  const row = rowOf(ref.model, place);
  const chosen = (await kv.get('aiClass'))?.[ref.connectionId + ' ' + ref.model];
  return { ref, provider, place, name: whomOf(connection, ref.model), label: info?.name ?? ref.model, cls: chosen ?? row.cls, family: row.family };
}
