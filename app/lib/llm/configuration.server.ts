import { type ActiveModelSelection, providerEntry } from '#app/lib/llm/catalog';

/**
 * Whether this server holds a key for the active provider.
 *
 * APART FROM THE REGISTRY, because a route that only reads has to ask this too,
 * and nothing a reader can reach may import the provider client.
 */
export type RegistryStatus = { configured: true } | { configured: false; reason: string };

/**
 * Read an API key from the environment.
 *
 * An empty string counts as absent: an unset variable and one set to nothing are
 * the same operator mistake, and only one of them would otherwise reach the
 * provider as a malformed credential.
 *
 * @returns the key, or null. Only the registry may use the value.
 */
export function readApiKey(envVar: string): string | null {
  const raw = process.env[envVar];
  return raw === undefined || raw === '' ? null : raw;
}

/**
 * Is the active provider's key present?
 *
 * Never throws, and never reads the key VALUE into the reason string: the
 * status is rendered on an admin page and written to logs.
 */
export function describeConfiguration(active: ActiveModelSelection): RegistryStatus {
  const entry = providerEntry(active.provider);
  if (readApiKey(entry.apiKeyEnvVar) === null) {
    return { configured: false, reason: `${entry.apiKeyEnvVar} is not set in the environment` };
  }
  return { configured: true };
}
