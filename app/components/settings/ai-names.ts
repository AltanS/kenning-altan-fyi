/** The names of connections as a learner reads them, the same in every language. Models: app/lib/ai/model/names.ts. */
import type { Connection, Place, ProviderId } from '#app/lib/ai/model/port';
import { PROVIDER_NAMES } from '#app/lib/ai/model/provider-names';
import { rowOf } from '#app/lib/ai/tutor/ask-table';
import type { Lang } from '#app/lib/lang';

/** "OpenRouter", "Ollama", "ai.example.org". The screens have their own words for the device and the browser. */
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
