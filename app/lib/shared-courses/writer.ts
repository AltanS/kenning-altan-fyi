/** The writer of a course on the public list. The course itself brings the strict form (own-course/format.ts). */
import { z } from 'zod';

import { PROVIDER_IDS } from '#app/lib/ai/model/port';
import type { Writer } from '#app/lib/own-course/format';

/** A server can be newer than the app that reads its list, so a new provider costs the name of the place and not the list. */
export const listedWriterSchema: z.ZodType<Writer, unknown> = z.object({
  via: z.enum(PROVIDER_IDS).nullable().catch(null),
  model: z.string(),
});
