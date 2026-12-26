/**
 * Which engine translates which pair on which tier (design/F2/FINAL.md section 4).
 * The browser engine answers first where it exists, then Bergamot.
 * Bergamot is weak for every pair that goes through English, and for English to Turkish (a tiny model).
 * The model gives a second answer for German and Turkish only, the one pair where it was measured.
 */
import type { EngineChoice, EngineTable } from '#app/lib/ai/contracts';
import type { PairKey } from '#app/lib/lang';

const GOOD: EngineChoice = { first: ['browser', 'bergamot'], second: null, weak: [] };
const WEAK: EngineChoice = { first: ['browser', 'bergamot'], second: null, weak: ['bergamot'] };
const WITH_SECOND: EngineChoice = { first: ['browser', 'bergamot'], second: 'model', weak: ['bergamot'] };

const NO_MODEL = {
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

const MODEL = { ...NO_MODEL, 'de-tr': WITH_SECOND, 'tr-de': WITH_SECOND } satisfies Partial<
  Record<PairKey, EngineChoice>
>;

export const ENGINE_TABLE: EngineTable = { a: NO_MODEL, b: NO_MODEL, c: MODEL, d: MODEL };
