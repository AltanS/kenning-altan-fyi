/** Whose rows a database holds. */
import type { KenningDb } from './db';
import { parseOwner } from './kv-values';

export async function readOwner(db: KenningDb): Promise<number | null> {
  const record = await db.kv.get('ownerUserId');
  return parseOwner(record?.value);
}

/** Nobody's, and not a guest's either (left-over.ts). The mark counts also when its value cannot be read. */
export async function isLeftOver(db: KenningDb): Promise<boolean> {
  return (await db.kv.get('leftOver')) !== undefined;
}
