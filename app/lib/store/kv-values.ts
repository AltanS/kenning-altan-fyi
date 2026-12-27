/**
 * The device-only values (KvValues), checked when they are read.
 *
 * An older build can open the store of a newer one after a rollback, so a value may be of a kind this
 * build does not know. Such a preference counts as never set: the screen falls back to its default
 * instead of failing on every start.
 */
import { z } from 'zod';

import { isGateTarget } from '#app/lib/ai/model/gate-rpc';
import { AI_PROBLEMS, PLACES, PROTOCOLS, PROVIDER_IDS, SCHEMA_LADDER } from '#app/lib/ai/model/port';
import type { JsonValue } from '#app/lib/json';
import { LANGS } from '#app/lib/lang';
import type { KvValues } from './ports';

export type KvKey = keyof KvValues;

export interface KvRecord {
  key: string;
  value: JsonValue;
}

type KvSchemas = { readonly [K in KvKey]: z.ZodType<KvValues[K]> };

const gateTarget = z
  .union([
    z.enum(['openrouter', 'anthropic', 'openai', 'google', 'mistral']),
    z.templateLiteral(['loopback:', z.number()]),
    z.templateLiteral(['https://', z.string()]),
    z.templateLiteral(['http://', z.string()]),
  ])
  .refine((target) => isGateTarget(target));

const connection = z.object({
  id: z.string().min(1),
  provider: z.enum(PROVIDER_IDS),
  protocol: z.enum(PROTOCOLS),
  place: z.enum(PLACES),
  baseUrl: z.string().nullable(),
  target: gateTarget.nullable(),
  label: z.string(),
  addedAt: z.number(),
});

const modelRef = z.object({ connectionId: z.string().min(1), model: z.string().min(1) });

const probe = z.object({
  at: z.number(),
  schema: z.enum(SCHEMA_LADDER).nullable(),
  streams: z.boolean(),
  thinkingOff: z.boolean(),
  firstMs: z.number().nullable(),
  tokensPerSecond: z.number().nullable(),
  problem: z.enum(AI_PROBLEMS).nullable(),
});

const offer = z.enum(['unseen', 'refused', 'accepted']);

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
  stripHiddenDay: z.number(),
  stripOff: z.boolean(),
  sentencesTranslated: z.number(),
  wordTapped: z.boolean(),
  aiConnections: z.array(connection),
  aiRoles: z.object({ tutor: modelRef.nullable(), fast: modelRef.nullable(), advanced: modelRef.nullable() }),
  aiStay: z.boolean(),
  aiCourseLimitUsd: z.number().positive(),
  aiProbes: z.record(z.string(), probe),
  aiClass: z.record(z.string(), z.enum(['small', 'middle', 'capable'])),
  aiDeviceModel: z.object({ chosen: z.string().nullable(), failed: z.array(z.string()) }),
  tutorOffer: offer,
  weekLessonClosed: z.number(),
  modelOffer: offer,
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
