/** The names of models as a learner reads them. Names are the same in every language. */
import type { ModelInfo, ModelRef, Place } from '#app/lib/ai/model/port';
import { rowOf } from '#app/lib/ai/tutor/ask-table';
import { SHORT_LIST } from '#app/lib/own-course/model-choice';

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

const KNOWN: ReadonlyMap<string, string> = new Map([...SHORT_LIST.advanced, ...SHORT_LIST.fast].map(({ id, name }) => [plainId(id), name]));

/** Our own name, else the one of the provider, else the id. */
export function modelName({ ref, place, info }: { ref: Pick<ModelRef, 'model'>; place: Place; info: Pick<ModelInfo, 'name'> | null }): string {
  if (place === 'device') return deviceModelName(rowOf(ref.model, place).family);
  const known = KNOWN.get(plainId(ref.model));
  // OpenRouter writes "Anthropic: Claude Haiku 5.5".
  return known ?? info?.name?.replace(/^[^:]{1,40}: /u, '') ?? ref.model;
}
