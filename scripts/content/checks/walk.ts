import { z } from 'zod';

import type { JsonValue } from '#app/lib/json';

const listSchema = z.array(z.json());
const recordSchema = z.record(z.string(), z.json());

/** Calls `visit` for every string leaf with its dotted path. */
export function walkStrings(node: JsonValue, visit: (path: string, text: string) => void, path = ''): void {
  const text = z.string().safeParse(node);
  if (text.success) {
    visit(path, text.data);
    return;
  }
  const list = listSchema.safeParse(node);
  const children = list.success ? Object.entries(list.data) : Object.entries(recordSchema.safeParse(node).data ?? {});
  for (const [key, child] of children) walkStrings(child, visit, path === '' ? key : `${path}.${key}`);
}
