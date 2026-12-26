/**
 * What a queued explain job is allowed to say.
 *
 * THIS SCHEMA IS THE PRIVACY BOUNDARY, AND IT IS THE MOST IMPORTANT THING IN
 * THIS FILE.
 *   A queued job carries a folded question, two language codes and the id of the
 *   row it reports into, and NOTHING about who asked for it. This product's
 *   claim is that looking something up does not build a record of the person who
 *   looked it up, and a queue row pairing a reader with a question would defeat
 *   that claim on its own, whatever the rest of the app does. It matters more
 *   here than on the phrase path, not less: a question is a more revealing thing
 *   to have typed than a sentence to translate.
 *
 *   `z.strictObject` is what makes the absence of an identity field ENFORCEABLE
 *   rather than a convention somebody remembers. An extra key is a parse error,
 *   so a future caller that helpfully threads a user id through gets a rejected
 *   enqueue at the boundary instead of a silently carried field in a JSONB
 *   column that nobody reads again until it matters.
 *
 *   `runId` is not an exception to that rule. It names an `explanations` row,
 *   which carries a question, two languages, a model and a status, and carries
 *   no reader either.
 *
 *   WHERE THE READER IS RECORDED, SO THIS FILE IS NOT READ AS MORE THAN IT
 *   SAYS. The job and the model that answers it still never learn who asked,
 *   and M200 did not change that. What M200 did change is the inference: a
 *   reader who follows the rule above to "therefore nothing about the asker is
 *   recorded anywhere" would now be wrong. A signed-in reader whose request
 *   OPENED a ledger row also got a row in `explanation_authorship`, in the same
 *   transaction and before the job was sent. That row existed by default, not by
 *   a decision the reader took; the name shown beside a public question is the
 *   part they switched on.
 *   See `drizzle/schema/explanation-authorship.ts`.
 *
 * NOTHING SENDS SUCH A JOB ANY MORE. The worker still knows the shape, for one
 * that was queued before the explain route ended.
 *
 * THE QUESTION AS TYPED IS NOT IN THE PAYLOAD, AND THAT IS NOT A PRIVACY POINT.
 *   The job reads it from its own row, which already holds it. Carrying it here
 *   too would mean the queue and the row could disagree about what was asked,
 *   and the row is the one a reader is served from.
 *
 * WHY THIS IS ITS OWN MODULE. The two reasons `phrase-job-payload.ts` gives: it
 *   breaks an evaluation cycle with `#app/workflows/types`, and the unit tier can
 *   read it without a database.
 *
 * NO SERVER IMPORTS BELONG HERE.
 */

import { z } from 'zod';

import { SERVED_LANGUAGES } from '#app/lib/dictionary/detect-language';

/** The one shape a queued explain job may carry. See the file comment. */
export const explainJobPayloadSchema = z.strictObject({
  /** The language the words in the question belong to. */
  from: z.enum(SERVED_LANGUAGES),
  /** The language the explanation is written in. */
  to: z.enum(SERVED_LANGUAGES),
  /**
   * The folded question, which is the cache key:
   * `normalizeQuery(raw, from).normalized`.
   *
   * It is here because the singleton key is built from it, and two readers
   * asking the same thing with different capitals have to collide.
   */
  questionNormalized: z.string().min(1),
  promptVersion: z.number().int().positive(),
  /**
   * The `explanations` row this job reports into.
   *
   * WRITTEN BEFORE THE ENQUEUE, IN THE REQUEST THAT ASKED. The pane reads the
   * latest row for a key to decide what to show, so a job with no row behind it
   * would leave a reader looking at nothing while a model was already answering.
   * The job's every exit path writes a terminal status onto this id.
   */
  runId: z.string().min(1),
});
