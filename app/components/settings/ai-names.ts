/** The names of providers and models as a learner reads them. Names are the same in every language. */
import type { Connection, ModelInfo, ModelRef, Place, ProviderId } from '#app/lib/ai/model/port';
import { rowOf } from '#app/lib/ai/tutor/ask-table';
import type { Lang } from '#app/lib/lang';
import { SHORT_LIST } from '#app/lib/own-course/model-choice';

/** null: the device and the browser have words of the interface, and a typed address has its host. */
const PROVIDER_NAMES = {
  device: null,
  browser: null,
  ollama: 'Ollama',
  lmstudio: 'LM Studio',
  llamacpp: 'llama.cpp',
  jan: 'Jan',
  vllm: 'vLLM',
  openrouter: 'OpenRouter',
  anthropic: 'Anthropic',
  openai: 'OpenAI',
  google: 'Google',
  mistral: 'Mistral',
  custom: null,
} as const satisfies Record<ProviderId, string | null>;

/** "OpenRouter", "Ollama", "ai.example.org". The label where there is neither, which only the device and the browser have. */
export function connectionName({ provider, baseUrl, label, place }: Pick<Connection, 'provider' | 'baseUrl' | 'label' | 'place'>): string {
  const name = PROVIDER_NAMES[provider];
  if (name !== null) return name;
  if (baseUrl === null) return label;
  const { host, hostname } = new URL(baseUrl);
  // Two programs on this computer differ in the port only.
  return place === 'this-computer' ? host : hostname;
}

export function providerName(provider: ProviderId): string {
  return PROVIDER_NAMES[provider] ?? provider;
}

/** The languages of the model that Chrome brings, out of the four of this app (research/providers-2026-12.md section 8). */
export const BROWSER_LANGS: readonly Lang[] = ['en', 'es', 'de'];

const DEVICE_FAMILIES: ReadonlyMap<string, string> = new Map([
  ['gemma-4-e2b', 'Gemma 4 E2B'],
  ['gemma-4-e4b', 'Gemma 4 E4B'],
  ['gemma-4-12b', 'Gemma 4 12B'],
]);

export function deviceModelName(family: string): string {
  const name = DEVICE_FAMILIES.get(family);
  if (name === undefined) throw new Error('No name for the model file of ' + family);
  return name;
}

/** "anthropic/claude-sonnet-5.6" and "claude-sonnet-5-6" are one model at two providers. */
export function plainId(id: string): string {
  return (id.toLowerCase().split('/').at(-1) ?? id).replaceAll('.', '-');
}

const KNOWN: ReadonlyMap<string, string> = new Map(
  [...SHORT_LIST.advanced, ...SHORT_LIST.fast].map(({ id, name }) => [plainId(id), name]),
);

/** Our own name, else the one of the provider, else the id. */
export function modelName({ ref, place, info }: { ref: Pick<ModelRef, 'model'>; place: Place; info: Pick<ModelInfo, 'name'> | null }): string {
  if (place === 'device') return deviceModelName(rowOf(ref.model, place).family);
  const known = KNOWN.get(plainId(ref.model));
  // OpenRouter writes "Anthropic: Claude Haiku 5.5".
  return known ?? info?.name?.replace(/^[^:]{1,40}: /u, '') ?? ref.model;
}

const MAKERS: readonly [start: string, name: string][] = [
  ['claude', 'Claude'],
  ['gemini', 'Gemini'],
  ['gpt', 'GPT'],
  ['mistral', 'Mistral'],
  ['ministral', 'Mistral'],
  ['gemma', 'Gemma'],
  ['qwen', 'Qwen'],
];

/** The family that two models share, or null. A checker from the same family misses the mistakes of the writer. */
export function sharedFamily(a: { model: string; place: Place }, b: { model: string; place: Place }): string | null {
  const [one, other] = [a, b].map(({ model, place }) => {
    const { family } = rowOf(model, place);
    return MAKERS.find(([start]) => family.startsWith(start))?.[1] ?? null;
  });
  return one !== undefined && one === other ? one : null;
}
