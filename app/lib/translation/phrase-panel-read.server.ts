/**
 * Where a typed SENTENCE stands, read and nothing else.
 *
 * IT IS ITS OWN FILE SO THAT READING CANNOT START WORK, for the reason
 * `panel-read.server.ts` states: a reader's poll gets here, and it may not lead
 * to the queue or to a provider. The half that may start a run is
 * `phrase-panel.server.ts`.
 *
 * IT ANSWERS THE SAME UNION THE WORD PATH ANSWERS, AND THAT IS A PRODUCT RULE,
 * NOT A CONVENIENCE.
 *   A reader must not be able to tell which branch answered them. So `ready`
 *   here carries one row, whose `lemma` is the translated sentence.
 *
 * THE CACHE IS READ FIRST AND WINS OUTRIGHT. A sentence with an answer is
 * `ready` even when a later attempt failed, because the reader is served the
 * answer and does not care that some retry went wrong afterwards.
 *
 * THE DATABASE IS A PARAMETER, NEVER AN IMPORT.
 */

import { isServedLanguage, type LanguageCode } from '#app/lib/dictionary/detect-language';
import { normalizeQuery } from '#app/lib/dictionary/normalize';
import type { DictionaryDb } from '#app/lib/dictionary/queries.server';
import type { TranslationPanel } from '#app/lib/translation/panel-read.server';
import type { TranslationRow } from '#app/lib/translation/translations-query.server';
import { latestPhrase, latestPhraseAnswer } from '#app/models/phrase-runs.server';

/** Which sentence, in which direction. */
export interface PhrasePanelKey {
  /** The text as the reader typed it, trimmed. It is what a new run would translate. */
  sourceText: string;
  /** The folded form, `normalizeQuery(sourceText, from).normalized`, which is the cache key. */
  sourceNormalized: string;
  from: LanguageCode;
  to: LanguageCode;
}

/**
 * One answered sentence, in the shape the pane already renders.
 *
 * `pos` IS NULL AND `generated` IS TRUE, both by construction. A sentence has no
 * part of speech, and every sentence on this path was written by a model, so
 * neither field is ever anything else.
 *
 * `translationId` CARRIES THE `phrase_translations` ROW ID, WHICH IS NOT AN EDGE
 * ID. Votes point at a dictionary edge, and there is no edge behind a sentence,
 * so the vote control must not be offered on a phrase answer. The id is carried
 * anyway because it identifies the row a reader is looking at, which is what a
 * report or a retraction would need. The counters are zero and the reader's own
 * vote is null for the same reason: nobody can vote on this.
 *
 * `note` IS NULL, AND NOT BECAUSE IT IS MISSING. The note says when one word is
 * used rather than another, and a sentence has no other word to be chosen over.
 */
function toRow(id: string, translation: string): TranslationRow {
  return {
    translationId: id,
    lemma: translation,
    pos: null,
    confidence: null,
    note: null,
    generated: true,
    up: 0,
    down: 0,
    myVote: null,
  };
}

/**
 * Read the cache and the ledger, and say where this sentence stands.
 *
 * IT NEVER ENQUEUES AND IT NEVER REFUSES. It holds no request, so it cannot ask
 * the rate limiter anything, and it starts nothing, so it has nothing to refuse.
 *
 * @param db The database handle.
 * @param key The sentence and the direction.
 * @returns One of `ready`, `translating`, `failed`, `budget` or `none`.
 */
export async function resolvePhrasePanel(db: DictionaryDb, key: PhrasePanelKey): Promise<TranslationPanel> {
  const answered = await latestPhraseAnswer(db, key);
  if (answered !== null && answered.translationText !== null) {
    return { state: 'ready', translations: [toRow(answered.id, answered.translationText)] };
  }

  const row = await latestPhrase(db, key);
  if (row === null) return { state: 'none' };
  if (row.status === 'pending') return { state: 'translating' };
  if (row.status === 'failed') return { state: 'failed', canRetry: true, error: row.error };
  if (row.status === 'budget') return { state: 'budget', reason: 'budget' };
  // `ok` with no text: the check above already returned for every readable
  // answer, so this is a row the writer left empty. It is treated as "nothing is
  // coming", exactly like a sentence nobody has ever asked about, and the
  // trigger half decides what to do next.
  return { state: 'none' };
}

/**
 * The key one polling request is about, read out of its query string.
 *
 * IT IS HERE RATHER THAN IN EACH ROUTE so the poll and the retry fold the text
 * the SAME way. Two copies of this would be two cache keys, and the second one
 * would miss every row the first one wrote while looking exactly right.
 *
 * @param url The request's URL. `q` is the text, `from` and `to` the direction.
 * @returns The key, or null when the text is empty or a language is not served.
 *   Null is not an error: a stale poll is an ordinary thing, and the route
 *   answers it with the same panel it would give an unknown word.
 */
export function phraseKeyFromRequest(url: URL): PhrasePanelKey | null {
  const raw = url.searchParams.get('q')?.trim() ?? '';
  const from = url.searchParams.get('from');
  const to = url.searchParams.get('to');
  if (raw === '' || !isServedLanguage(from) || !isServedLanguage(to)) return null;

  const normalized = normalizeQuery(raw, from).normalized;
  if (normalized === '') return null;
  return { sourceText: raw, sourceNormalized: normalized, from, to };
}
