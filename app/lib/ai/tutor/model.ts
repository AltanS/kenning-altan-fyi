/** Which model the tutor has on this device. It reads values and the list of the port, and asks no model. */
import { modelName } from '#app/lib/ai/model/names';
import type { Connection, ModelPort, Role } from '#app/lib/ai/model/port';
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

export interface Whom {
  name: string | null;
  maker: string | null;
}

/** Whom the words go to, as the sentence over the field names it. Nobody where they stay on the device. */
export function whomOf({ place, provider, baseUrl, label }: Connection, model: string): Whom {
  if (place === 'device' || place === 'browser') return { name: null, maker: null };
  // A typed address is its host: what stands behind it is not known.
  if (provider === 'custom' || provider === 'device' || provider === 'browser' || place === 'home-network' || place === 'address') {
    return { name: baseUrl === null ? label : new URL(baseUrl).host, maker: null };
  }
  const maker = provider === 'openrouter' ? MAKERS.get(model.split('/')[0] ?? '') : undefined;
  return { name: PROVIDER_NAMES[provider], maker: maker ?? null };
}

async function readRoleModel({ kv, port }: TutorModelDeps, role: Role): Promise<TutorModel | null> {
  const ref = (await kv.get('aiRoles'))?.[role] ?? null;
  if (ref === null) return null;
  const connection = (await kv.get('aiConnections'))?.find(({ id }) => id === ref.connectionId);
  if (connection === undefined) return null;
  // Only the name comes from the list. A model file that is still on its way is in no list, and it is still the tutor.
  const info = await port.info(ref);
  const { place, provider } = connection;
  const row = rowOf(ref.model, place);
  const chosen = (await kv.get('aiClass'))?.[ref.connectionId + ' ' + ref.model];
  return { ref, provider, place, ...whomOf(connection, ref.model), label: modelName({ ref, place, info }), cls: chosen ?? row.cls, family: row.family };
}

export async function readTutorModel(deps: TutorModelDeps): Promise<TutorModel | null> {
  return readRoleModel(deps, 'tutor');
}

const CAPABLE_ROLES: readonly Role[] = ['advanced', 'tutor', 'fast'];

export async function readCapableModel(deps: TutorModelDeps): Promise<TutorModel | null> {
  for (const role of CAPABLE_ROLES) {
    const model = await readRoleModel(deps, role);
    if (model !== null) return model;
  }
  return null;
}
