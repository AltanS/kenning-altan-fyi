/** Which model feature a screen may offer. A closed gate means no control at all. */
import { z } from 'zod';
import type { AiGatesMode, FeatureGate, GateContext, GateEntry, GateFile } from '#app/lib/ai/contracts';
import { LANGS } from '#app/lib/lang';
import gates from './gates.json';

export interface GateRecord extends GateEntry {
  /** Why this run cannot open the gate, whoever reads it. Written by the score script. */
  cannotPass?: string;
}

export interface GateRecords extends Omit<GateFile, 'entries'> {
  entries: GateRecord[];
}

const entrySchema = z.object({
  modelId: z.string(),
  feature: z.enum(['explain-sentence', 'more-examples', 'talk', 'translate']),
  target: z.enum(LANGS),
  source: z.enum(LANGS).nullable(),
  tier: z.enum(['a', 'b', 'c', 'd']),
  samples: z.number(),
  clean: z.number(),
  wrong: z.number(),
  misfit: z.number(),
  promptHash: z.string(),
  itemsHash: z.string(),
  readBy: z.string(),
  readAt: z.string(),
  pass: z.boolean(),
  cannotPass: z.string().min(1).optional(),
});

export const gateFileSchema = z.object({ generatedAt: z.string(), entries: z.array(entrySchema) });

export const GATE_FILE: GateRecords = gateFileSchema.parse(gates);

function matches(entry: GateEntry, context: GateContext): boolean {
  return (
    entry.modelId === context.modelId &&
    entry.feature === context.feature &&
    entry.target === context.target &&
    entry.source === context.source
  );
}

export function createGate(file: GateRecords, mode: AiGatesMode): FeatureGate {
  return {
    decide(context) {
      const entry = file.entries.find((candidate) => matches(candidate, context));
      if (entry === undefined) return 'closed';
      // A reader cannot make up for a run that is too thin, whatever the file says about a pass.
      if (entry.readBy !== '') return entry.pass && entry.cannotPass === undefined ? 'open' : 'closed';
      // The preview exists to show unread output, good or bad. With no sample there is nothing to have run.
      return mode === 'preview' && entry.samples > 0 ? 'unread' : 'closed';
    },
  };
}

/** A `try` for the same reason as in build-info.ts: an undefined constant can only be seen by reading it. */
export function gatesMode(read: () => string): AiGatesMode {
  try {
    return read() === 'preview' ? 'preview' : 'enforced';
  } catch {
    return 'enforced';
  }
}

export const AI_GATES_MODE: AiGatesMode = gatesMode(() => __KENNING_AI_GATES__);
