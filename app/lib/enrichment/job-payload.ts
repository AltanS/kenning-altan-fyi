/**
 * What a queued enrichment job is allowed to say.
 *
 * THIS SCHEMA IS THE PRIVACY BOUNDARY, AND IT IS THE MOST IMPORTANT THING IN
 * THIS DIRECTORY.
 *   A queued job carries a headword and a language pair, and NOTHING about who
 *   asked for it. This product's claim is that looking a word up does not build
 *   a record of the person looking it up, and a queue row pairing an account
 *   with a searched word would defeat that claim on its own, whatever the rest
 *   of the app does.
 *
 *   `z.strictObject` is what makes "no accountId" ENFORCEABLE rather than a
 *   convention somebody remembers. An extra key is a parse error, so a future
 *   caller that helpfully threads a user id through gets a rejected enqueue at
 *   the boundary instead of a silently carried field in a JSONB column that
 *   nobody reads again until it matters.
 *
 * NOTHING SENDS SUCH A JOB ANY MORE. The worker still knows the shape, for one that
 * was queued before study notes ended.
 *
 * NO SERVER IMPORTS BELONG HERE.
 */

import { z } from 'zod';

import { SERVED_LANGUAGES } from '#app/lib/dictionary/detect-language';

/** The one shape a queued enrichment job may carry. See the file comment. */
export const enrichmentJobPayloadSchema = z.strictObject({
  headwordId: z.string().min(1),
  from: z.enum(SERVED_LANGUAGES),
  to: z.enum(SERVED_LANGUAGES),
  promptVersion: z.number().int().positive(),
});

export type EnrichmentJobPayload = z.infer<typeof enrichmentJobPayloadSchema>;
