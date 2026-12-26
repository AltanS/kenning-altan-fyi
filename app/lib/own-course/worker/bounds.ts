/**
 * What the worker checks itself before it spends money. A screen has the same limits, and a command still does not
 * have to come from our screen.
 */
import { z } from 'zod';

import { LIMIT_MAX_USD, WISH_MAX, type MakerCommand } from './protocol';

const typed = z.string().max(WISH_MAX);
const limit = z.number().positive().max(LIMIT_MAX_USD);

const boundsSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('plan'), wish: z.object({ request: typed.min(1), asked: z.object({ question: z.string(), answer: typed }).nullish() }), limitUsd: limit }),
  z.object({ type: z.literal('rewrite'), note: typed.nullable(), limitUsd: limit }),
  z.object({ type: z.literal('go'), limitUsd: limit.optional() }),
]);

const BOUNDED: ReadonlySet<MakerCommand['type']> = new Set(['plan', 'rewrite', 'go']);

/** Throws for a command that is out of bounds. */
export function checkBounds(command: MakerCommand): void {
  if (BOUNDED.has(command.type)) boundsSchema.parse(command);
}
