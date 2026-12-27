/** Who wrote a course, as the file names them. */
import { dialectOf, isLocal, type ProviderId } from '#app/lib/ai/model/port';
import { writerSchema, type Writer } from './format';
import { modelName, providerName } from './model-names';

/** What a paste names instead of a model: nobody can know which chat it was. */
export const PASTED_WRITER = { via: null, model: 'pasted answer' } as const satisfies Writer;

const MODEL_LETTERS = 100;
const NAMELESS = 'a model';

const isStorable = (model: string): boolean => writerSchema.safeParse({ via: null, model }).success;

/**
 * The file takes no text that looks like an address, and a local server may name its models like one, such as
 * "hf.example/team/model". A run must not fail for that at its end, so the name gives up a piece at a time.
 */
function storedName(model: string): string {
  const [name = model] = model.split('@');
  const last = name.split('/').at(-1) ?? name;
  const plain = last.replaceAll(/[^\p{L}\p{N}-]+/gu, ' ');
  return [name, last, plain].map((candidate) => candidate.trim().slice(0, MODEL_LETTERS)).find(isStorable) ?? NAMELESS;
}

export function writerOf({ provider, model }: { provider: ProviderId; model: string }): Writer {
  return { via: provider, model: storedName(model) };
}

/** Several writers as one entry of the file: each model once, in at most 100 letters. null for none. */
export function joinWriters(writers: readonly Writer[]): Writer | null {
  const [first] = writers;
  if (first === undefined) return null;
  const models = [...new Set(writers.flatMap(({ model }) => model.split(', ')))];
  while (models.length > 1 && models.join(', ').length > MODEL_LETTERS) models.pop();
  return { via: writers.every(({ via }) => via === first.via) ? first.via : null, model: models.join(', ') };
}

/** A writer as a page names it. */
export type ShownWriter =
  /** On a learner's device: our engine, the browser, or a server on their own computer. */
  | { place: 'device'; model: string }
  | { place: 'provider'; model: string; provider: string }
  /** A paste, an address that somebody typed, or models of several places. Only the model has a name. */
  | { place: 'unknown'; model: string };

/** The name of the model, "Claude Sonnet 5.6", or its id where we know no name. Several stand with commas between. */
export function shownWriter({ via, model: id }: Writer): ShownWriter {
  const model = id.split(', ').map(modelName).join(', ');
  if (via === null) return { place: 'unknown', model };
  if (isLocal(dialectOf(via).place)) return { place: 'device', model };
  const provider = providerName(via);
  return provider === null ? { place: 'unknown', model } : { place: 'provider', model, provider };
}

/** The answer of a chat that somebody pasted: no model has a name then. */
export function isPasted({ model }: Writer): boolean {
  return model === PASTED_WRITER.model;
}

/** The same model wrote a course and solved it. */
export function isSameWriter(one: Writer, other: Writer): boolean {
  return one.via === other.via && one.model === other.model;
}
