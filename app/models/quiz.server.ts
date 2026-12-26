/**
 * The quiz scaffold: the shared pool of starter cards for a language pair.
 *
 * NO NEW CARDS ARE WRITTEN. The cards that are there are still read, and the owner
 * can delete the pool of a pair.
 *
 * THE DATABASE IS A PARAMETER, NEVER AN IMPORT, for the same reason every other
 * `.server.ts` model in this app follows: `drizzle/db.ts` opens a connection pool
 * at module load.
 */
import { and, eq } from 'drizzle-orm';

import type { LanguageCode } from '#app/lib/dictionary/detect-language';
import type { DictionaryDb } from '#app/lib/dictionary/queries.server';
import { quizScaffoldCards, quizScaffoldRuns, type SelectQuizScaffoldCard } from '#drizzle/schema';

/** One card as the quiz deck reads it. */
export interface QuizScaffoldCardView {
  id: string;
  lemma: string;
  translation: string;
  note: string | null;
}

function toView(row: SelectQuizScaffoldCard): QuizScaffoldCardView {
  return { id: row.id, lemma: row.lemma, translation: row.translation, note: row.note };
}

/**
 * The scaffold pool for one language pair, oldest first.
 *
 * ORDER IS ARBITRARY BUT STABLE. Every card in the pool is equally "the
 * scaffold": there is no ranking signal like `rank.ts` reads for a dictionary
 * answer, so `created_at` is read only to make two calls in the same request
 * agree with each other, not because older is better.
 */
export async function listScaffoldCards(
  db: DictionaryDb,
  params: { from: LanguageCode; to: LanguageCode; limit: number },
): Promise<QuizScaffoldCardView[]> {
  const rows = await db
    .select()
    .from(quizScaffoldCards)
    .where(and(eq(quizScaffoldCards.fromLanguageCode, params.from), eq(quizScaffoldCards.toLanguageCode, params.to)))
    .orderBy(quizScaffoldCards.createdAt)
    .limit(params.limit);
  return rows.map(toView);
}

/** What deleting one pair's scaffold pool actually removed. */
export interface DeleteScaffoldPoolResult {
  cardsDeleted: number;
  runDeleted: boolean;
}

/**
 * Delete one language pair's entire scaffold pool: every card, and the run row
 * beside them.
 *
 * NOTHING FILLS THE POOL AGAIN, so this is for good. There is no per-card edit and
 * no moderation queue here, on purpose: a wrong scaffold word is rare enough that
 * deleting the pair is the whole feature.
 *
 * BOTH DELETES SHARE ONE TRANSACTION, so an operator never sees a pair with its
 * cards gone but its run row still there, or the reverse.
 */
export async function deleteScaffoldPool(
  db: DictionaryDb,
  params: { from: LanguageCode; to: LanguageCode },
): Promise<DeleteScaffoldPoolResult> {
  return db.transaction(async (tx) => {
    const deletedCards = await tx
      .delete(quizScaffoldCards)
      .where(and(eq(quizScaffoldCards.fromLanguageCode, params.from), eq(quizScaffoldCards.toLanguageCode, params.to)))
      .returning({ id: quizScaffoldCards.id });
    const deletedRuns = await tx
      .delete(quizScaffoldRuns)
      .where(and(eq(quizScaffoldRuns.fromLanguageCode, params.from), eq(quizScaffoldRuns.toLanguageCode, params.to)))
      .returning({ from: quizScaffoldRuns.fromLanguageCode });
    return { cardsDeleted: deletedCards.length, runDeleted: deletedRuns.length > 0 };
  });
}
