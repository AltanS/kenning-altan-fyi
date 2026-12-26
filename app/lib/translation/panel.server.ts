/**
 * Whether asking a model for a translation is the right move, and the asking.
 *
 * ONLY THE OWNER'S KEY REACHES THIS FILE, through `translate-request.server.ts`
 * and the CLI. No screen and no route of a reader starts a run any more.
 *
 * THE SPLIT IS THE SAME ONE `app/lib/enrichment/` MAKES, AND FOR THE SAME
 * REASON.
 *   `resolveTranslationPanel` in `panel-read.server.ts` READS and never enqueues,
 *   so a poll can call it every three seconds without queueing a fresh job.
 *   `resolveTriggeredTranslationPanel` is the half that may start work, and a
 *   caller runs it once per question. Folding the two together is how somebody
 *   who waits a minute pays for twenty runs of one translation.
 *
 * THE ZERO-SENSE SHORT CIRCUIT IS GONE, AND THAT IS WHY THIS FILE EXISTS AT
 * ALL.
 *   `resolveEnrichmentPanel` returns idle when a headword has no sense, and
 *   `triggerEnrichment` then returns without enqueuing, so 93.3% of German
 *   headwords could never grow a translation however many readers asked. Here a
 *   headword with no sense is not a reason to stop: it is exactly the case the
 *   job was written to answer, so it falls through to the guards and enqueues.
 *
 * THE DATABASE IS A PARAMETER, NEVER AN IMPORT.
 */

import { isBudgetExhausted } from '#app/lib/abuse/budget.server';
import { checkTriggerRateLimit } from '#app/lib/abuse/rate-limit.server';
import type { DictionaryDb } from '#app/lib/dictionary/queries.server';
import { enqueueTranslation } from '#app/lib/translation/enqueue.server';
import type { RejectionReason } from '#app/lib/translation/rejection';
import { MAX_TRANSLATION_RUNS_PER_DAY } from '#app/lib/translation/limits';
import {
  resolveTranslationPanel,
  type TranslationPanel,
  type TranslationPanelKey,
  type TranslationRefusal,
} from '#app/lib/translation/panel-read.server';
import { countRunsToday } from '#app/models/translation-runs.server';
import { PROMPT_VERSION } from '#app/prompts/translation/version';

export type { TranslationPanel, TranslationRefusal, TranslationRow } from '#app/lib/translation/panel-read.server';

export interface ResolveTriggeredTranslationPanelParams extends TranslationPanelKey {
  /** The screen's own request. The rate limiter reads its cookie and its address. */
  request: Request;
  /**
   * Whether the reader asked for this again after a failure.
   *
   * `false`, the search path: a failed pair stays failed, so one provider outage
   * does not re-queue a job on every reload of every word it touched.
   * `true`: somebody asked again on purpose, so the failure is stepped over and
   * the three guards decide. No caller passes it today, the retry button of the
   * old screen is answered with a 410.
   */
  retry?: boolean;
  /**
   * The reader rejected the answer they were shown, and this is why.
   *
   * IT IS THE ONE THING THAT STEPS OVER A `ready` PAIR, and therefore the one
   * way a paid model call is made for a pair that already has an answer. Every
   * other caller reads a `ready` pair and stops, which is what keeps a search
   * free once a word has been translated. `null`, the default, is every caller
   * but one.
   *
   * THE COOLDOWN IS THE CALLER'S, NOT THIS FUNCTION'S. This module owns the
   * three guards, which are about the installation's money and the caller's
   * rate; the re-run cooldown is keyed on the reader's ACT of rejecting, on a
   * `(headword, direction)` pair, and nothing here has ever heard of it. The
   * route of the reject button used to read and stamp it. That route answers with
   * a 410 now, so no caller passes this field today.
   */
  rerun?: { reason: RejectionReason } | null;
}

/**
 * Read, then start the work if starting it is the right move.
 *
 * THE THREE GUARDS RUN IN THIS ORDER, AND THE ORDER IS THE POINT.
 *   `isBudgetExhausted` first: an installation-wide fact, cheap to ask and
 *   settled without touching a per-caller counter. `countRunsToday` against
 *   `MAX_TRANSLATION_RUNS_PER_DAY` second, the only one that costs a query, but
 *   still one that spends nothing of the caller's own allowance.
 *   `checkTriggerRateLimit` LAST, immediately before the enqueue it guards,
 *   because calling it is itself the spend: it bumps the caller's address and
 *   session counters unconditionally, on every call, allowed or not. A search
 *   the other two guards were always going to refuse must not also cost the
 *   reader one of their twenty tokens an hour. This is also why it runs last
 *   rather than first: the enrichment trigger for the same headword calls this
 *   same limiter once per search too, so a search that never reaches enqueue
 *   spends nothing here and the visible cost per search stays that one bump,
 *   not two.
 *
 * A READY OR TRANSLATING PAIR IS NEVER COUNTED AND NEVER REFUSED. Neither one
 * would start work, so running them past the limiter would charge the honest
 * majority for requests that spend nothing, and leave the same allowance to the
 * script walking untranslated words.
 *
 * IT NEVER THROWS. The dictionary rows beside the pane are already a result, so
 * a queue or a guard having an opinion must not turn a search into a 500.
 *
 * @param db The database handle.
 * @param params The pair, the request, whether this is a retry, and whether a
 *   reader rejected the answer this pair already has.
 * @returns The panel to render.
 */
export async function resolveTriggeredTranslationPanel(
  db: DictionaryDb,
  params: ResolveTriggeredTranslationPanelParams,
): Promise<TranslationPanel> {
  const { request, retry = false, rerun = null, headwordId, from, to, accountId } = params;
  const key: TranslationPanelKey = { headwordId, from, to, accountId };

  const resolved = await resolveTranslationPanel(db, key);

  // A `translating` pair ALWAYS stops here, re-run or not. A job for this key is
  // already in flight, so starting a second one buys nothing: the singleton key
  // would dedupe it away in any case, and the reader is about to be handed a
  // fresh answer whichever request queued the run they are waiting on.
  if (resolved.state === 'translating') return resolved;

  // A `ready` pair stops here too, UNLESS the reader rejected the answer. That
  // exception is the one place in this app a paid call is made for a pair that
  // already has one, and it is made on purpose: the reader has read the answer
  // and said it is wrong, so serving them the same rows again is the one thing
  // that certainly does not help. Every other caller reads `ready` and stops,
  // which is what keeps a second search for a translated word free.
  //
  // THE COOLDOWN THAT BOUNDS THIS IS THE CALLER'S. It is keyed on the reader's
  // act of rejecting rather than on the state of the pane, so this function
  // cannot own it and does not try: a caller reads it before calling here and
  // stamps it only when work actually started.
  if (resolved.state === 'ready' && rerun === null) return resolved;

  // `failed` keeps its own rule: the search path leaves a failure alone, the
  // retry button steps over it, and a rejection steps over it as well.
  if (resolved.state === 'failed' && !retry && rerun === null) return resolved;

  // A RE-RUN IS REFUSED BY THE THREE GUARDS EXACTLY LIKE A FIRST RUN, in the
  // same order, below. A reject button that skipped them would be a money hole
  // with a friendly label on it: an unbounded way to spend past the daily cap,
  // past an exhausted budget and past the caller's own rate limit, reachable by
  // anybody with a session.
  const refusal = await refuseTranslation(db, request);
  if (refusal !== null) return { state: 'budget', reason: refusal };

  // THE QUEUE PAYLOAD IS BUILT FIELD BY FIELD, NOT SPREAD FROM THE KEY. The key
  // now carries an account id so the rows can be marked with the reader's own
  // vote, and a job payload must never carry one: a queued row naming a reader
  // and a headword is the search log this product says it does not keep.
  const outcome = await enqueueTranslation(db, {
    headwordId,
    from,
    to,
    promptVersion: PROMPT_VERSION,
    rerunReason: rerun?.reason ?? null,
  });
  // A DEDUPED ENQUEUE IS STILL `translating`. The work is already queued or
  // running under this key, which is what the singleton key exists to arrange,
  // and the run row the first caller opened is what the pane will poll.
  if (outcome.outcome === 'unavailable') {
    return { state: 'failed', canRetry: true, error: 'the translation queue is not available' };
  }
  return { state: 'translating' };
}

/**
 * Which of the three guards turns this trigger away, or `null` when none does.
 *
 * THE RATE LIMIT IS ASKED LAST. It is the only guard that spends anything on
 * the way to a `null`, so the two free questions run first and a pair the
 * budget or the daily cap was always going to refuse never touches it.
 *
 * @param db The database handle, for the day's run count.
 * @param request The caller's own request.
 */
async function refuseTranslation(db: DictionaryDb, request: Request): Promise<TranslationRefusal | null> {
  if (await isBudgetExhausted()) return 'budget';
  if ((await countRunsToday(db)) >= MAX_TRANSLATION_RUNS_PER_DAY) return 'daily-cap';
  const verdict = await checkTriggerRateLimit(request);
  if (!verdict.allowed) return 'rate-limited';
  return null;
}
