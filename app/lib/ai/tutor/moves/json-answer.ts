/** An answer in JSON. The provider was asked to hold the model to the schema, and not every provider can. */
import type { z } from 'zod';

/** Models without a schema put the object between fences, or a word of their own before it. */
const OBJECT = /\{.*\}/su;

/**
 * For a prompt whose answer is JSON: “word” in place of "word". A straight quote inside a string of JSON makes some
 * models close the string there, and then they write blank lines to the end (measured with Gemma 4, 2026-12-27).
 */
export const curlyQuotes = (text: string): string => text.replaceAll(/"([^"\n]+)"/gu, '“$1”');

/** null: no object of this shape. Nothing is repaired. */
export function readJson<Schema extends z.ZodType>(schema: Schema, text: string): z.infer<Schema> | null {
  const [found] = OBJECT.exec(text.normalize('NFC')) ?? [];
  if (found === undefined) return null;
  try {
    return schema.safeParse(JSON.parse(found)).data ?? null;
  } catch {
    return null;
  }
}
