/**
 * Models for a script, straight through the adapter of the app: no page, no gate and no store between them.
 * A model is written as "provider:model", for example "openrouter:anthropic/claude-sonnet-5.6" or "ollama:qwen3.5:9b".
 * The key of a cloud provider comes from the environment: OPENROUTER_API_KEY, OPENAI_API_KEY and so on.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { z } from 'zod';

import { createWireAdapter, type WireAdapter } from '#app/lib/ai/model/adapters/wire';
import { startingCaps } from '#app/lib/ai/model/caps';
import { dialectOf, PROVIDER_IDS, type AskRequest, type AskResult, type ModelInfo, type ModelRef, type ProviderId } from '#app/lib/ai/model/port';
import { BROWSER_SURROUNDINGS } from '#app/lib/ai/model/surroundings';
import { rowOf } from '#app/lib/ai/tutor/ask-table';
import { knownWords } from '#app/lib/own-course/forms/known-words';
import type { MakerPort, ModelFacts } from '#app/lib/own-course/model-facts';
import { conceptSchema } from '../../content/schema';

const SURROUNDINGS = { ...BROWSER_SURROUNDINGS, isOnline: () => true, permission: () => Promise.resolve('unknown' as const) };

const CONCEPTS = resolve(import.meta.dirname, '../../content/lexicon/concepts');

/** The word list as the content of the repository has it, which the pack of the app is built from. */
export function readConcepts(): z.infer<typeof conceptSchema>[] {
  return readdirSync(CONCEPTS).flatMap((name) => z.array(conceptSchema).parse(JSON.parse(readFileSync(resolve(CONCEPTS, name), 'utf8'))));
}

/** The provider stands in for the id of a connection. */
export function refOf(text: string): ModelRef {
  const at = text.indexOf(':');
  return { connectionId: providerOf(text.slice(0, at)), model: text.slice(at + 1) };
}

function providerOf(name: string): ProviderId {
  const provider = PROVIDER_IDS.find((id) => id === name);
  if (provider === undefined) throw new Error(`No provider is called "${name}".`);
  return provider;
}

interface Reached {
  adapter: WireAdapter;
  models: readonly ModelInfo[];
}

export interface AdapterModelsInput {
  onAnswer: (call: { purpose: string; ref: ModelRef; result: AskResult }) => void;
}

export function createAdapterModels({ onAnswer }: AdapterModelsInput): MakerPort {
  const reached = new Map<ProviderId, Promise<Reached>>();

  async function reach(provider: ProviderId): Promise<Reached> {
    const dialect = dialectOf(provider);
    if (dialect.baseUrl === null) throw new Error(`${provider} has no address of its own.`);
    const key = process.env[`${provider.toUpperCase()}_API_KEY`] ?? null;
    const adapter = createWireAdapter({ send: fetch, dialect, place: dialect.place, baseUrl: dialect.baseUrl, readKey: () => key, surroundings: SURROUNDINGS });
    const check = await adapter.check();
    if (!check.ok) throw new Error(`${provider}: ${check.problem}`);
    return { adapter, models: check.models };
  }

  function reachedAt(ref: ModelRef): Promise<Reached> {
    const provider = providerOf(ref.connectionId);
    const known = reached.get(provider) ?? reach(provider);
    reached.set(provider, known);
    return known;
  }

  async function about(ref: ModelRef): Promise<ModelFacts> {
    const { models } = await reachedAt(ref);
    const dialect = dialectOf(providerOf(ref.connectionId));
    const unknown: ModelInfo = { id: ref.model, name: null, caps: startingCaps(dialect), capsFrom: 'default', price: null, priceFrom: 'unknown' };
    return {
      info: models.find(({ id }) => id === ref.model) ?? unknown,
      provider: dialect.provider,
      place: dialect.place,
      cls: rowOf(ref.model, dialect.place).cls,
    };
  }

  return {
    about,
    words: async (lang) => knownWords(readConcepts(), lang),
    async ask(ref, request: AskRequest) {
      const { info } = await about(ref);
      if (info === null) throw new Error(`${ref.model} is not there.`);
      const { adapter } = await reachedAt(ref);
      const result = await adapter.ask({ info, request });
      onAnswer({ purpose: request.purpose, ref, result });
      return result;
    },
  };
}
