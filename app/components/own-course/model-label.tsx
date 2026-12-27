/** The name of a model, else its id in the mono face. */
import { knownName } from '#app/lib/own-course/model-names';

export function ModelLabel({ id, name = null }: { id: string; /** What the provider calls it. */ name?: string | null }) {
  return knownName(id) ?? name ?? <span className="font-mono wrap-anywhere">{id}</span>;
}
