/**
 * Where a translation stands, read and nothing else.
 *
 * IT IS ITS OWN FILE SO THAT READING CANNOT START WORK. The poll route
 * `api.translation.$headwordId.ts` answers readers, and no route a reader can
 * reach may lead to the queue or to a provider
 * (`tests/unit/no-reader-reaches-a-provider.test.ts`). The half that may start a
 * run is `panel.server.ts`, and only the owner's key gets there.
 *
 * `no-entry` IS NOT THE ENRICHMENT PANEL'S "NO PROVIDER KEY" REASON, AND IT
 * NEVER MAPS ONTO IT. That panel keeps its two idle reasons apart because
 * collapsing them made a server with a healthy provider key read exactly like one
 * with no key. This union carries no configuration reason at all: `no-entry`
 * means the query matched no headword, and the CALLER produces it, not the
 * function here.
 *
 * THE DATABASE IS A PARAMETER, NEVER AN IMPORT.
 */

import type { LanguageCode } from '#app/lib/dictionary/detect-language';
import type { DictionaryDb } from '#app/lib/dictionary/queries.server';
import { listTranslationsInto, type TranslationRow } from '#app/lib/translation/translations-query.server';
import { latestRun } from '#app/models/translation-runs.server';

export type { TranslationRow } from '#app/lib/translation/translations-query.server';

/**
 * Which guard turned a trigger away.
 *
 * THE FIRST THREE RENDER THE SAME SENTENCE, and the distinction is kept anyway.
 * The reader is told one thing, that today's limit is reached and tomorrow is
 * when to come back, because none of the three is actionable and naming the
 * machinery would only be noise. An operator reading a log, or a test asserting
 * the gate ORDER, needs to know which of the three spoke, and a union that
 * collapsed them could not say.
 *
 * `too-long` IS THE ONE THAT READS DIFFERENTLY, AND ONLY THE PHRASE PATH EVER
 * PRODUCES IT. It is the one refusal a reader can act on: their text is over
 * the cap, and a shorter one goes through immediately, so telling them to come
 * back tomorrow would be a lie. It lives in this union rather than in a sixth
 * panel state because the pane has exactly five states and renders one
 * component for both branches; a reader must not be able to tell which branch
 * answered them.
 */
export type TranslationRefusal = 'rate-limited' | 'budget' | 'daily-cap' | 'too-long';

/** Translations exist for this pair. Nothing is queued and nothing is spent. */
export interface TranslationPanelReady {
  state: 'ready';
  translations: TranslationRow[];
}

/** A run for this key is open. The pane polls until it is not. */
export interface TranslationPanelTranslating {
  state: 'translating';
}

/**
 * The latest run for this key ended badly.
 *
 * `canRetry` is a literal `true` rather than a boolean, because there is no
 * failed state this product offers no retry for: a translation run is cheap, it
 * writes a NEW append-only row rather than rewriting this one, and the three
 * guards run again on the way. A boolean here would invite a future caller to
 * set it false and leave a reader with a dead end and no way back.
 */
export interface TranslationPanelFailed {
  state: 'failed';
  canRetry: true;
  /** The developer-facing reason, for a log. It is never rendered: the pane shows one translated line. */
  error: string | null;
}

/** A guard refused. Nothing was queued, and nothing is coming today. */
export interface TranslationPanelBudget {
  state: 'budget';
  reason: TranslationRefusal;
}

/**
 * No headword matched the query at all.
 *
 * PRODUCED BY THE LOADER, NEVER BY EITHER FUNCTION HERE. Both of them are given
 * a headword id, so by the time they run the entry exists by construction. The
 * loader is the only caller that can see an empty hit list, so it is the only
 * one that can say this.
 */
export interface TranslationPanelNoEntry {
  state: 'no-entry';
}

/**
 * Nothing has happened for this pair yet.
 *
 * IT IS AN INTERNAL ANSWER, NOT A PANE STATE. The resolver cannot decide what
 * "no translation and no run" should look like, because that depends on whether
 * the caller is allowed to start work: the loader turns it into `translating` or
 * `budget`, and the read-only polling route passes it through unchanged, where
 * the pane treats it as "the run has not been recorded yet, ask again".
 */
export interface TranslationPanelNone {
  state: 'none';
}

/** Everything the translation pane can be told, as one discriminated union. */
export type TranslationPanel =
  | TranslationPanelReady
  | TranslationPanelTranslating
  | TranslationPanelFailed
  | TranslationPanelBudget
  | TranslationPanelNoEntry
  | TranslationPanelNone;

/** The pair a panel is about. One headword, one direction. */
export interface TranslationPanelKey {
  headwordId: string;
  from: LanguageCode;
  to: LanguageCode;
  /**
   * Whose votes to mark as "mine" on the rows this panel carries.
   *
   * IT IS ON THE KEY SO EVERY CALLER HAS TO SEE IT. The reader who is looking
   * at an answer is the reader whose own vote has to be pressed on it, and the
   * three routes that resolve a panel all have a session in hand. Omitting it,
   * or passing `null`, means no per-account read is issued at all and every
   * `myVote` is `null`, which is the right answer for the public polling route
   * when nobody is signed in.
   */
  accountId?: number | null;
}

/**
 * Read the corpus and the run ledger, and say where this pair stands.
 *
 * IT NEVER ENQUEUES AND IT NEVER REFUSES. It holds no request, so it cannot ask
 * the rate limiter anything, and it starts nothing, so it has nothing to refuse.
 *
 * THE CORPUS IS READ FIRST AND WINS OUTRIGHT. A pair with rows is `ready` even
 * when the latest run failed, because a later reader is served the rows and does
 * not care that some earlier attempt to add more of them went wrong.
 *
 * @param db The database handle.
 * @param key The headword and the direction.
 * @returns One of `ready`, `translating`, `failed`, `budget` or `none`.
 */
export async function resolveTranslationPanel(db: DictionaryDb, key: TranslationPanelKey): Promise<TranslationPanel> {
  const translations = await listTranslationsInto(db, {
    headwordId: key.headwordId,
    to: key.to,
    accountId: key.accountId,
  });
  if (translations.length > 0) return { state: 'ready', translations };

  const run = await latestRun(db, key);
  if (run === null) return { state: 'none' };
  if (run.status === 'pending') return { state: 'translating' };
  if (run.status === 'failed') return { state: 'failed', canRetry: true, error: run.error };
  if (run.status === 'budget') return { state: 'budget', reason: 'budget' };
  // `ok` with no rows: the run finished and the model had nothing to add, so
  // there is no answer and nothing is coming. The trigger half decides what to
  // do about that, exactly as it does for a pair nobody has ever asked about.
  return { state: 'none' };
}
