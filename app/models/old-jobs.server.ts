/**
 * Ends what the old app still had to do.
 *
 * WHY. Its queue sent words, questions and topics of readers to a language model. Kenning does not do that
 * any more, and says so on its privacy page. A job that waited while the new version was deployed must not
 * run later, not even when somebody starts the old worker against this database again.
 *
 * AT EVERY START. While a deploy is under way the old version can still queue a job. The next start of this one
 * takes it. On a database that never had the old app there is nothing to do.
 *
 * A FAILURE STOPS THE SERVER. Nobody would read a log line about texts that are still waiting to be sent.
 */
import { eq, sql } from 'drizzle-orm';
import { z } from 'zod';

import { createComponentLogger } from '#app/lib/logger';
import type { Database } from '#drizzle/database';
import { explanations, phraseTranslations, quizScaffoldRuns, rooms, translationRuns } from '#drizzle/schema';

const log = createComponentLogger('OldJobs');

/** What a run says that will never run. Whoever reads the row later learns that it did not fail by itself. */
const ENDED = 'ended: this server does not ask a language model any more';

const queueSchema = z.array(z.object({ hasQueue: z.boolean() })).length(1);

/** Deletes the waiting jobs and closes their runs, all or nothing. */
export async function endOldJobs(db: Database): Promise<void> {
  const deleted = await db.transaction(async (tx) => {
    await closeRuns(tx);
    return deleteJobs(tx);
  });
  if (deleted > 0) log.info('Old jobs deleted', { count: deleted });
}

/** The queue lives in a schema of its own, which its library made and no migration of ours knows. */
async function deleteJobs(tx: Database): Promise<number> {
  const { rows } = await tx.execute(sql`select to_regclass('pgboss.job') is not null as "hasQueue"`);
  const [found] = queueSchema.parse(rows);
  if (!found?.hasQueue) return 0;
  const { rowCount } = await tx.execute(sql`delete from pgboss.job where state in ('created', 'retry', 'active')`);
  return rowCount ?? 0;
}

/** The old app would wait for an open row for ever. A failed one has a button to try again there. */
async function closeRuns(tx: Database): Promise<void> {
  const ended = { status: 'failed', error: ENDED, finishedAt: new Date() };
  await tx.update(translationRuns).set(ended).where(eq(translationRuns.status, 'pending'));
  await tx.update(phraseTranslations).set(ended).where(eq(phraseTranslations.status, 'pending'));
  await tx.update(explanations).set(ended).where(eq(explanations.status, 'pending'));
  await tx.update(quizScaffoldRuns).set(ended).where(eq(quizScaffoldRuns.status, 'pending'));
  await tx.update(rooms).set({ ...ended, stage: null, updatedAt: ended.finishedAt }).where(eq(rooms.status, 'pending'));
}
