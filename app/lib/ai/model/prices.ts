/**
 * Our bundled list of models, cut from models.dev (scripts/ai/prices.ts). Its prices are a guess that can be months
 * old, so a screen says "about". The list of a provider and a test on this device both win over it (model-info.ts).
 */
import { z } from 'zod';

import type { BundledModel } from './model-info';
import type { Effort, ProviderId } from './port';
import list from './prices.json';

const EFFORTS: readonly Effort[] = ['none', 'minimal', 'low', 'medium', 'high'];

/** Prices in dollars for a million tokens. The efforts in one text, "" for a model that does not think. */
const rowSchema = z.tuple([
  z.enum(['openrouter', 'anthropic', 'openai', 'google', 'mistral']),
  z.string(),
  z.string(),
  z.number().nullable(),
  z.number().nullable(),
  z.number().nullable(),
  z.number().nullable(),
  z.enum(['strict', 'json']).nullable(),
  z.string().nullable(),
]);
export type BundledRow = z.infer<typeof rowSchema>;

const MILLION = 1_000_000;

function modelOf([, , name, input, output, contextTokens, maxOutputTokens, schema, efforts]: BundledRow): BundledModel {
  return {
    name,
    schema,
    effort: efforts === null ? null : EFFORTS.filter((effort) => efforts.split(' ').includes(effort)),
    contextTokens,
    maxOutputTokens,
    price: input === null || output === null ? null : { prompt: input / MILLION, completion: output / MILLION },
  };
}

const keyOf = (provider: ProviderId, id: string): string => provider + ' ' + id;

let rows: ReadonlyMap<string, BundledRow> | null = null;

/** Read at the first question and not when the page starts. */
function allRows(): ReadonlyMap<string, BundledRow> {
  rows ??= new Map(z.array(rowSchema).parse(list.rows).map((row) => [keyOf(row[0], row[1]), row]));
  return rows;
}

/** null: a local place, a typed address, or a model that is newer than our copy. */
export function bundledModel({ provider, id }: { provider: ProviderId; id: string }): BundledModel | null {
  const row = allRows().get(keyOf(provider, id));
  return row === undefined ? null : modelOf(row);
}
