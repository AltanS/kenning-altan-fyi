/**
 * Text that every database and every server takes.
 *
 * Text that was cut by length can end in half an emoji. Such a half is no character: Postgres refuses the
 * row, and it would never reach the account. The same goes for the NUL character.
 */
import { z } from 'zod';

import type { JsonValue } from '#app/lib/json';

const HALF_CHARACTER = /\p{Surrogate}/gu;
const text = z.string();
const record = z.record(z.string(), z.custom<JsonValue>());

export function wellFormedText(value: string): string {
  return value.replaceAll(HALF_CHARACTER, '\uFFFD').replaceAll('\u0000', '');
}

/** The same row, with every text in it repaired. */
export function wellFormedRow<T extends { id: string }>(row: T): T {
  const repaired = Object.entries(row).map(([key, value]) => [key, wellFormedValue(value)] as const);
  return Object.assign({ ...row }, Object.fromEntries(repaired));
}

function wellFormedValue(value: JsonValue): JsonValue {
  const asText = text.safeParse(value);
  if (asText.success) return wellFormedText(asText.data);
  if (Array.isArray(value)) return value.map((part) => wellFormedValue(part));
  const asRecord = record.safeParse(value);
  if (!asRecord.success) return value;
  return Object.fromEntries(Object.entries(asRecord.data).map(([key, part]) => [key, wellFormedValue(part)]));
}
