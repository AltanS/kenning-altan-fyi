/** The name of a model from our list, else its id in the mono face. */
import { knownName } from '#app/lib/own-course/model-choice';

export function ModelLabel({ id }: { id: string }) {
  return knownName(id) ?? <span className="font-mono wrap-anywhere">{id}</span>;
}
