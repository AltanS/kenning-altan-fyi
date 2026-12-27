import type { KenningDb } from './db';
import { HIDDEN_KV, REMOVED_KV } from './maker-keys';

/**
 * Deletes what the first builds of course mode kept, the OpenRouter key with it. Nothing is moved: course mode was
 * never released, and the learner connects again.
 */
export async function forgetOldAiValues(db: KenningDb): Promise<void> {
  await db.kv.bulkDelete([...REMOVED_KV, HIDDEN_KV.oldKey]);
}
