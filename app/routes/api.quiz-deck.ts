import type { Route } from './+types/api.quiz-deck';
import { isServedLanguage, type LanguageCode } from '#app/lib/dictionary/detect-language';
import { QUIZ_DECK_TARGET_COUNT } from '#app/lib/quiz/build-deck';
import type { ReviewCard } from '#app/lib/review/session';
import { resolveUser } from '#app/middleware/auth';
import { listExplanationAsks } from '#app/models/explanation-asks.server';
import { explanationKeyString, explanationStandings } from '#app/models/explanations.server';
import { listScaffoldCards } from '#app/models/quiz.server';
import { listSearchHistory } from '#app/models/search-history.server';
import { getRawDb } from '#drizzle/db';

/**
 * `GET /api/quiz-deck?from=<code>&to=<code>`, for a tab of the old app that opens
 * its quiz: the reader's own search history and answered questions, and the
 * starter words that exist for the pair.
 *
 * IT READS AND STARTS NOTHING. A thin deck used to order new starter words from a
 * model. Now it is served as it is. The `favorites` count that an old tab still
 * sends decided that order, so nothing reads it any more.
 *
 * FAVOURITES NEVER APPEAR HERE. They live in the device's own store and the
 * server cannot read them.
 */

/** How many of this reader's history rows to read before filtering to the pair. Generous, since most will not match. */
const HISTORY_READ_LIMIT = 200;

/** How many of this reader's asks to read before filtering to the pair. */
const EXPLANATION_READ_LIMIT = 50;

/** How much of an answer becomes the back of a quiz card. Shorter than the `/explanations` list preview: a flashcard back is read at a glance, not skimmed. */
const EXPLANATION_CARD_CHARS = 100;

function toLanguage(value: string | null): LanguageCode | null {
  return isServedLanguage(value) ? value : null;
}

export async function loader({ request }: Route.LoaderArgs): Promise<Response> {
  const user = await resolveUser(request);
  if (user === null) return Response.json({ history: [], explanations: [], scaffold: [] });

  const url = new URL(request.url);
  const from = toLanguage(url.searchParams.get('from'));
  const to = toLanguage(url.searchParams.get('to'));
  if (from === null || to === null || from === to) return Response.json({ history: [], explanations: [], scaffold: [] });

  const db = getRawDb();

  const historyRows = await listSearchHistory(user.id, HISTORY_READ_LIMIT);
  const history: ReviewCard[] = historyRows
    .filter((row) => row.fromLanguage === from && row.toLanguage === to && row.translation !== null)
    .map((row) => ({ id: `history:${row.id}`, lemma: row.query, translation: row.translation ?? '', note: '' }));

  const { rows: askRows } = await listExplanationAsks(user.id, { limit: EXPLANATION_READ_LIMIT });
  const matchingAsks = askRows.filter((row) => row.fromLanguage === from && row.toLanguage === to);
  const standings = await explanationStandings(
    db,
    matchingAsks.map((row) => ({ from: row.fromLanguage, to: row.toLanguage, questionNormalized: row.questionNormalized })),
  );
  const explanationCards: ReviewCard[] = matchingAsks
    .map((row) => {
      const answer = standings.get(
        explanationKeyString({ from: row.fromLanguage, to: row.toLanguage, questionNormalized: row.questionNormalized }),
      )?.answer;
      if (answer === undefined || answer === null) return null;
      return { id: `explain:${row.id}`, lemma: row.question, translation: answer.answer.slice(0, EXPLANATION_CARD_CHARS), note: '' };
    })
    .filter((card): card is ReviewCard => card !== null);

  const scaffoldRows = await listScaffoldCards(db, { from, to, limit: QUIZ_DECK_TARGET_COUNT });
  const scaffold: ReviewCard[] = scaffoldRows.map((row) => ({
    id: `scaffold:${row.id}`,
    lemma: row.lemma,
    translation: row.translation,
    note: row.note ?? '',
  }));

  return Response.json({ history, explanations: explanationCards, scaffold });
}
