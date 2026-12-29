/**
 * Forgets the addresses and the counters that nobody needs any more, once a day.
 *
 * A TIMER, NOT A JOB QUEUE. Two short DELETEs and an UPDATE need
 * no retry and no history: what one run misses, the next one takes. Every run
 * does the whole work, so it does not matter how often the process restarts.
 */
import { getRawDb } from '#drizzle/db';
import { createComponentLogger } from '#app/lib/logger';
import { pruneExpiredMcpData } from '#app/lib/mcp/tokens.server';
import type { Database } from '#drizzle/database';
import { forgetOldCounters } from '#app/models/mail-quota.server';
import { forgetOldRequests } from '#app/models/signup-requests.server';

const log = createComponentLogger('Cleaning');

const DAY_MS = 24 * 60 * 60 * 1000;

export async function forgetOldSignUpData(db: Database, at: Date): Promise<void> {
  await forgetOldRequests(db, at);
  await forgetOldCounters(db, at);
  await pruneExpiredMcpData(db, at);
}

/** Cleans now and then every day. `server.ts` calls it once, after the database is open. */
export function startDailyCleaning(): void {
  void clean();
  setInterval(clean, DAY_MS).unref();
}

/** A failure is not worth a crash. The next day does the same work again. */
async function clean(): Promise<void> {
  try {
    await forgetOldSignUpData(getRawDb(), new Date());
  } catch (cause) {
    log.error('The daily cleaning failed', { reason: cause instanceof Error ? cause.message : String(cause) });
  }
}
