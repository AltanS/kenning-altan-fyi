/**
 * Whether asking a model for a typed SENTENCE is the right move, and the asking.
 *
 * ONLY THE OWNER'S KEY REACHES THIS FILE, through `translate-request.server.ts`
 * and the CLI. No screen and no route of a reader starts a run any more.
 *
 * THE SPLIT IS THE SAME ONE `panel.server.ts` MAKES, AND FOR THE SAME REASON.
 *   `resolvePhrasePanel` in `phrase-panel-read.server.ts` READS and never
 *   enqueues. `resolveTriggeredPhrasePanel` is the half that may start work, and
 *   a caller runs it once per question.
 *
 * THE DATABASE IS A PARAMETER, NEVER AN IMPORT.
 */

import { isBudgetExhausted } from '#app/lib/abuse/budget.server';
import { checkTriggerRateLimit } from '#app/lib/abuse/rate-limit.server';
import type { DictionaryDb } from '#app/lib/dictionary/queries.server';
import { ENDED_RUN_ERROR } from '#app/lib/ended-run';
import { MAX_PHRASE_RUNS_PER_DAY, PHRASE_MAX_CHARS } from '#app/lib/translation/limits';
import type { TranslationPanel, TranslationRefusal } from '#app/lib/translation/panel-read.server';
import { enqueuePhrase } from '#app/lib/translation/phrase-enqueue.server';
import { resolvePhrasePanel, type PhrasePanelKey } from '#app/lib/translation/phrase-panel-read.server';
import { countPhraseRunsToday } from '#app/models/phrase-runs.server';
import { PHRASE_PROMPT_VERSION } from '#app/prompts/phrase/version';

export interface ResolveTriggeredPhrasePanelParams extends PhrasePanelKey {
  /** The screen's own request. The rate limiter reads its cookie and its address. */
  request: Request;
  /**
   * Whether the reader asked for this again after a failure.
   *
   * `false`, the search path: a failed sentence stays failed, so one provider
   * outage does not re-queue a job on every reload.
   * `true`: somebody asked again on purpose, so the failure is stepped over and
   * the guards decide. No caller passes it today, see `panel.server.ts`.
   */
  retry?: boolean;
}

/**
 * Read, then start the work if starting it is the right move.
 *
 * THE FOUR GUARDS RUN IN THIS ORDER, AND THE ORDER IS THE POINT.
 *   The LENGTH CAP first, because it is free and certain: it needs no query, no
 *   clock and no shared counter, and a text over the cap can never be translated
 *   however much budget is left, so asking anything else about it would be work
 *   spent on a refusal that was already decided.
 *   The RATE LIMIT second. It is the per-caller guard, and it is what stands
 *   between one script and the whole day's allowance: a caller already over it
 *   must not be able to read the installation's counters by paying nothing for
 *   the answer.
 *   The PER-DAY PHRASE CAP third, and the BUDGET last, both installation-wide.
 *
 * AN ANSWERED OR RUNNING SENTENCE IS NEVER COUNTED AND NEVER REFUSED. Neither
 * one would start work, so running them past the limiter would charge the honest
 * majority for requests that spend nothing.
 *
 * IT NEVER THROWS. The dictionary rows beside the pane are already a result, so
 * a queue or a guard having an opinion must not turn a search into a 500.
 *
 * @param db The database handle.
 * @param params The sentence, the direction, the request, and whether this is a
 *   retry.
 * @returns The panel to render.
 */
export async function resolveTriggeredPhrasePanel(
  db: DictionaryDb,
  params: ResolveTriggeredPhrasePanelParams,
): Promise<TranslationPanel> {
  const { request, retry = false, sourceText, sourceNormalized, from, to } = params;
  const key: PhrasePanelKey = { sourceText, sourceNormalized, from, to };

  const resolved = await resolvePhrasePanel(db, key);
  if (resolved.state === 'ready' || resolved.state === 'translating') return resolved;
  // A run of a reader that the worker ended was never tried, so it does not count.
  const wasTried = resolved.state === 'failed' && resolved.error !== ENDED_RUN_ERROR;
  if (wasTried && !retry) return resolved;

  const refusal = await refusePhrase(db, request, sourceText);
  // A refusal WRITES NOTHING. No row is opened, so nothing newer than the
  // existing state exists, and a reader who comes back under a fresh allowance
  // reaches the same enqueue this one did not.
  if (refusal !== null) return { state: 'budget', reason: refusal };

  const outcome = await enqueuePhrase(db, { from, to, sourceText, sourceNormalized, promptVersion: PHRASE_PROMPT_VERSION });
  // A DEDUPED ENQUEUE IS STILL `translating`. The work is already queued or
  // running under this key, which is what the singleton key exists to arrange,
  // and the row the first caller opened is what the pane will poll.
  if (outcome.outcome === 'unavailable') {
    return { state: 'failed', canRetry: true, error: 'the translation queue is not available' };
  }
  return { state: 'translating' };
}

/**
 * Which guard turns this trigger away, or `null` when none does.
 *
 * The order is stated on `resolveTriggeredPhrasePanel` and proved by
 * `tests/unit/phrase-panel-gate.test.ts`, which reads the call log rather than
 * the returned reason: asserting only the reason would pass on an
 * implementation that asked every guard and picked a winner afterwards, which
 * is a different program.
 *
 * @param db The database handle, for the day's run count.
 * @param request The caller's own request.
 * @param sourceText The text as typed, which is what the length cap measures.
 */
async function refusePhrase(db: DictionaryDb, request: Request, sourceText: string): Promise<TranslationRefusal | null> {
  if (sourceText.length > PHRASE_MAX_CHARS) return 'too-long';
  const verdict = await checkTriggerRateLimit(request);
  if (!verdict.allowed) return 'rate-limited';
  if ((await countPhraseRunsToday(db)) >= MAX_PHRASE_RUNS_PER_DAY) return 'daily-cap';
  if (await isBudgetExhausted()) return 'budget';
  return null;
}
