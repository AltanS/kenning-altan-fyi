/** One byte form per content: object keys sorted, lists in the order given. */
import { z } from 'zod';

const jsonSchema = z.json();
type Json = z.infer<typeof jsonSchema>;

const listSchema = z.array(jsonSchema);
const recordSchema = z.record(z.string(), jsonSchema);

function sortKeys(node: Json): Json {
  const list = listSchema.safeParse(node);
  if (list.success) return list.data.map(sortKeys);
  const record = recordSchema.safeParse(node);
  if (!record.success) return node;
  return Object.fromEntries(Object.entries(record.data).toSorted(([a], [b]) => (a < b ? -1 : 1)).map(([key, child]) => [key, sortKeys(child)]));
}

export function canonicalJson<Value>(value: Value): string {
  return JSON.stringify(sortKeys(jsonSchema.parse(JSON.parse(JSON.stringify(value)))));
}
