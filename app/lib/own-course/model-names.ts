/**
 * The name of a model that a person reads, from the id that a provider writes. A course is read on devices that never
 * had this connection, so the name comes out of the id and not out of a list of a provider. Names of products, so no
 * language file holds them.
 */
import type { ProviderId } from '#app/lib/ai/model/port';

const words = (text: string): string =>
  text
    .split('-')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');

interface Family {
  /** Reads the id without its vendor and without its hash, in lower case. */
  pattern: RegExp;
  name: (found: Record<string, string | undefined>) => string;
}

/** The families of the ask table (app/lib/ai/tutor/ask-table.ts) and of our short list. Dates at the end stay out. */
const FAMILIES: readonly Family[] = [
  { pattern: /^claude-(?<kind>[a-z]+)-(?<major>\d{1,2})(?:[.-](?<minor>\d{1,2}))?(?!\d)/u, name: ({ kind = '', major, minor }) => `Claude ${words(kind)} ${major}${minor === undefined ? '' : `.${minor}`}` },
  { pattern: /^gpt-(?<version>\d+(?:\.\d+)?)(?:-(?<kind>[a-z]+))?/u, name: ({ version, kind }) => `GPT-${version}${kind === undefined ? '' : ` ${words(kind)}`}` },
  { pattern: /^gemini-(?<version>\d+(?:\.\d+)?)-(?<kind>flash-lite|flash|pro)/u, name: ({ version, kind = '' }) => `Gemini ${version} ${words(kind)}` },
  { pattern: /^gemini-nano/u, name: () => 'Gemini Nano' },
  { pattern: /^gemma-?(?<version>\d+)[-:](?<size>e?\d+b)/u, name: ({ version, size = '' }) => `Gemma ${version} ${size.toUpperCase()}` },
  { pattern: /^mistral-(?<version>\d+(?:\.\d+)?)-(?<kind>[a-z]+)/u, name: ({ version, kind = '' }) => `Mistral ${version} ${words(kind)}` },
  { pattern: /^ministral-(?<size>\d+b)/u, name: ({ size = '' }) => `Ministral ${size.toUpperCase()}` },
  { pattern: /^qwen(?<version>\d+(?:\.\d+)?)[-:](?<size>\d+b)/u, name: ({ version, size = '' }) => `Qwen ${version} ${size.toUpperCase()}` },
];

/** null: no family that we know. The screen then shows the id in the mono face. */
export function knownName(id: string): string | null {
  const [plain = ''] = (id.split('/').at(-1) ?? id).toLowerCase().split('@');
  for (const { pattern, name } of FAMILIES) {
    const found = pattern.exec(plain);
    if (found !== null) return name({ ...found.groups });
  }
  return null;
}

export function modelName(id: string): string {
  return knownName(id) ?? id;
}

/** OpenRouter passes a question on to the company of the model. By the first word of its ids. */
const COMPANIES: ReadonlyMap<string, string> = new Map([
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

/** null: the id names no company, or one that we do not know. */
export function companyOf(id: string): string | null {
  return COMPANIES.get(id.split('/')[0] ?? '') ?? null;
}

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
