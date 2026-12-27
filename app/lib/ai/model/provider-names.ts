/** What the providers call themselves. The same in every language. */
import type { ProviderId } from './port';

/** null: only the address tells who that is. */
export const PROVIDER_NAMES = {
  device: 'This device',
  browser: 'This browser',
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
