/** What the page and packs.worker.ts say to each other. Both sides parse what they get. */
import { z } from 'zod';

import { packEntrySchema } from '#app/lib/packs/manifest-schema';

export const jobResultSchema = z.discriminatedUnion('ok', [
  z.object({ ok: z.literal(true) }),
  z.object({
    ok: z.literal(false),
    reason: z.enum(['network', 'hash', 'no-room', 'evicted', 'cancelled', 'other-tab']),
  }),
]);
export type JobResult = z.infer<typeof jobResultSchema>;

export const toWorkerSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('start'), entry: packEntrySchema }),
  z.object({ type: z.literal('abort') }),
]);
export type ToWorker = z.infer<typeof toWorkerSchema>;

export const fromWorkerSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('progress'), received: z.number() }),
  z.object({ type: z.literal('done'), result: jobResultSchema }),
]);
export type FromWorker = z.infer<typeof fromWorkerSchema>;
