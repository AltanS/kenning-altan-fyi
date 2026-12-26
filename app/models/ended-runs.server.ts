/**
 * Marks the run of a reader as ended.
 *
 * Every function here touches a run only while it is still open, so a job that is
 * delivered twice cannot write over an answer. Nothing is deleted.
 */
import { and, eq } from 'drizzle-orm';

import type { DictionaryDb } from '#app/lib/dictionary/queries.server';
import { entrySensesQuery } from '#app/lib/dictionary/entry.server';
import { ENDED_RUN_ERROR } from '#app/lib/ended-run';
import type { EnrichmentJobPayload } from '#app/lib/enrichment/job-payload';
import type { QuizScaffoldJobPayload } from '#app/lib/quiz/scaffold-job-payload';
import type { RoomJobPayload } from '#app/lib/rooms/job-payload';
import { getActiveModel } from '#app/models/app-settings.server';
import { recordEnrichmentFailure } from '#app/models/enrichments.server';
import { explanations, phraseTranslations, quizScaffoldRuns, rooms, translationRuns } from '#drizzle/schema';

function endedNow() {
  return { status: 'failed', error: ENDED_RUN_ERROR, finishedAt: new Date() } as const;
}

export async function endTranslationRun(db: DictionaryDb, runId: string): Promise<void> {
  const isOpen = and(eq(translationRuns.id, runId), eq(translationRuns.status, 'pending'));
  await db.update(translationRuns).set(endedNow()).where(isOpen);
}

export async function endPhrase(db: DictionaryDb, runId: string): Promise<void> {
  const isOpen = and(eq(phraseTranslations.id, runId), eq(phraseTranslations.status, 'pending'));
  await db.update(phraseTranslations).set(endedNow()).where(isOpen);
}

export async function endExplanation(db: DictionaryDb, runId: string): Promise<void> {
  const isOpen = and(eq(explanations.id, runId), eq(explanations.status, 'pending'));
  await db.update(explanations).set(endedNow()).where(isOpen);
}

export async function endRoom(db: DictionaryDb, { roomId, attempt }: RoomJobPayload): Promise<void> {
  const isOpen = and(eq(rooms.id, roomId), eq(rooms.attempt, attempt), eq(rooms.status, 'pending'));
  await db
    .update(rooms)
    .set({ ...endedNow(), stage: null, updatedAt: new Date() })
    .where(isOpen);
}

export async function endScaffoldRun(db: DictionaryDb, { from, to }: QuizScaffoldJobPayload): Promise<void> {
  const isOpen = and(
    eq(quizScaffoldRuns.fromLanguageCode, from),
    eq(quizScaffoldRuns.toLanguageCode, to),
    eq(quizScaffoldRuns.status, 'pending'),
  );
  await db.update(quizScaffoldRuns).set(endedNow()).where(isOpen);
}

/**
 * Study notes have no row while they wait. A failed one for the first sense is what
 * an open tab reads as "it did not work". The notes that are there stay.
 */
export async function endEnrichment(db: DictionaryDb, payload: EnrichmentJobPayload): Promise<void> {
  const [sense] = await entrySensesQuery(db, payload.headwordId);
  if (sense === undefined) return;
  const { provider, model } = await getActiveModel();
  await recordEnrichmentFailure(db, {
    ...payload,
    senseId: sense.senseId,
    provider,
    model,
    error: ENDED_RUN_ERROR,
    latencyMs: 0,
  });
}
