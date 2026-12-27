/** What a model can do, as long as nobody has asked it. */
import { defaultCaps, type Dialect, type ModelCaps, type ProviderId } from './port';

/**
 * Tried by hand with Ollama 0.33 and llama.cpp 0.3. Both hold a model to a schema, both stop its thinking with
 * "none", and neither says so in its list. Asked for plain JSON, Ollama lets a model write a list in a code fence.
 */
const HOLDS_A_SCHEMA: ReadonlySet<ProviderId> = new Set<ProviderId>(['ollama', 'llamacpp']);

export function startingCaps(dialect: Dialect): ModelCaps {
  const known = defaultCaps(dialect);
  if (!HOLDS_A_SCHEMA.has(dialect.provider)) return known;
  return { ...known, schema: 'strict', effort: dialect.effortField === null ? [] : ['none', 'low', 'medium', 'high'] };
}
