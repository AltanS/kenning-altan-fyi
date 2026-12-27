/**
 * Which engine translates which pair on which tier (design/F2/FINAL.md section 4).
 * The browser engine answers first where it exists, then Bergamot.
 * Bergamot is weak for every pair that goes through English, and for English to Turkish (a tiny model).
 */
import type { EngineChoice, EngineTable } from '#app/lib/ai/contracts';
import type { PairKey } from '#app/lib/lang';

const GOOD: EngineChoice = { first: ['browser', 'bergamot'], weak: [] };
const WEAK: EngineChoice = { first: ['browser', 'bergamot'], weak: ['bergamot'] };

const EVERY_TIER = {
  'de-en': GOOD,
  'en-de': GOOD,
  'en-es': GOOD,
  'es-en': GOOD,
  'tr-en': GOOD,
  'en-tr': WEAK,
  'de-tr': WEAK,
  'tr-de': WEAK,
  'de-es': WEAK,
  'es-de': WEAK,
  'es-tr': WEAK,
  'tr-es': WEAK,
} satisfies Partial<Record<PairKey, EngineChoice>>;

export const ENGINE_TABLE: EngineTable = { a: EVERY_TIER, b: EVERY_TIER, c: EVERY_TIER, d: EVERY_TIER };
