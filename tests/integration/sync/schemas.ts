/** What the answers look like on the wire, for the tests that read them. */
import { z } from 'zod';

import { SYNC_COLLECTIONS } from '../../../app/lib/sync/wire';

export const refusal = z.strictObject({ error: z.string() });
export const epochChanged = z.strictObject({ error: z.literal('epoch-changed'), epoch: z.uuid().nullable() });

export const pushAnswer = z.strictObject({
  epoch: z.uuid(),
  before: z.number(),
  after: z.number(),
  rejected: z.array(z.strictObject({ c: z.enum(SYNC_COLLECTIONS), id: z.string(), reason: z.string() })),
});

export const pullAnswer = z.strictObject({
  epoch: z.uuid().nullable(),
  rows: z.array(
    z.strictObject({
      seq: z.number(),
      c: z.enum(SYNC_COLLECTIONS),
      id: z.string(),
      l: z.number(),
      d: z.string(),
      u: z.number(),
      s: z.record(z.string(), z.array(z.number())).optional(),
      del: z.boolean(),
      p: z.record(z.string(), z.json()).nullable(),
    }),
  ),
  cursor: z.number(),
  more: z.boolean(),
  blobVersion: z.number(),
});
