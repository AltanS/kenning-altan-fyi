/**
 * The device-only values (KvValues), checked when they are read.
 *
 * An older build can open the store of a newer one after a rollback, so a value may be of a kind this
 * build does not know. Such a preference counts as never set: the screen falls back to its default
 * instead of failing on every start.
 */
import { z } from 'zod';

import type { JsonValue } from '#app/lib/json';
import { LANGS } from '#app/lib/lang';
import { StartedPlanSchema } from '#app/lib/tutor/today/started-plan';
import type { KvValues } from './ports';

export type KvKey = keyof KvValues;

export interface KvRecord {
  key: string;
  value: JsonValue;
}

type KvSchemas = { readonly [K in KvKey]: z.ZodType<KvValues[K]> };

const KV_SCHEMAS: KvSchemas = {
  deviceId: z.string().min(1),
  ownerUserId: z.number().int().nullable(),
  leftOver: z.object({ leftBy: z.array(z.number().int()) }),
  syncPause: z.object({ reason: z.enum(['expired', 'other-account', 'signed-out']), at: z.number() }).nullable(),
  syncCursor: z.object({ epoch: z.string().nullable(), seq: z.number() }),
  legacyCopied: z.array(z.string()),
  legacyErased: z.array(z.string()),
  wasLeft: z.boolean(),
  blobMergedFor: z.object({ userId: z.number(), version: z.number() }),
  carriedOverFor: z.number(),
  sourceLanguage: z.enum([...LANGS, 'detect']),
  targetLanguage: z.enum(LANGS),
  lastExportAt: z.number(),
  nudgeShownOn: z.string(),
  tier: z.enum(['a', 'b', 'c', 'd']),
  lastFinishedDay: z.number(),
  startedPlan: StartedPlanSchema,
  stripHiddenDay: z.number(),
  stripOff: z.boolean(),
  sentencesTranslated: z.number(),
  modelOffer: z.enum(['unseen', 'refused', 'accepted']),
  makerModels: z.object({ advanced: z.string().min(1), fast: z.string().min(1) }),
  makerLimitUsd: z.number().positive(),
  makerStay: z.boolean(),
};

export function parseKv<K extends KvKey>(key: K, value: JsonValue | undefined): KvValues[K] | undefined {
  const parsed = KV_SCHEMAS[key].safeParse(value);
  return parsed.success ? parsed.data : undefined;
}

/** Unlike a preference, an owner that cannot be read must throw. "No owner" would hand the rows to the next account. */
export function parseOwner(value: JsonValue | undefined): number | null {
  if (value === undefined) return null;
  return KV_SCHEMAS.ownerUserId.parse(value);
}
