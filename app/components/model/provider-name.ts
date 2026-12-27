/** The names of the places a model runs at. They are names of products, so no language file holds them. */
import type { ProviderId } from '#app/lib/ai/model/port';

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

/** null: the learner's own device, or an address that somebody typed. */
export function providerName(provider: ProviderId): string | null {
  return PROVIDER_NAMES[provider];
}
