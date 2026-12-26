/** Whose rows a database holds. */
import type { KenningDb } from './db';
import { parseOwner } from './kv-values';

export async function readOwner(db: KenningDb): Promise<number | null> {
  const record = await db.kv.get('ownerUserId');
  return parseOwner(record?.value);
}
