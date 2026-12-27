import type { KenningDb } from './db';
import { HIDDEN_KV, REMOVED_KV } from './maker-keys';

/**
 * Deletes what the first builds of course mode kept, the OpenRouter key with it. Nothing is moved: course mode was
 * never released, and the learner connects again.
 *
 * NOBODY CALLS IT YET. The old screens still read these values, so whoever takes the last of them out calls this in
 * `beforeUse` of dexie-store.ts.
 */
export async function forgetOldAiValues(db: KenningDb): Promise<void> {
  await db.kv.bulkDelete([...REMOVED_KV, HIDDEN_KV.oldKey]);
}
