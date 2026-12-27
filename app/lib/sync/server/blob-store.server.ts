/**
 * The one document that a tab of the old app syncs: read it, or write a new version under a compare-and-swap.
 *
 * WHY IT IS STILL HERE. The new app reads the document once per version and merges it into its rows
 * (`sync/client/cycle.ts`). And an old tab that is still open pushes its last changes, at the latest at the
 * sign-out, and then deletes its own database whether the push worked or not. Without this route the words of
 * that tab would be gone. It goes with `sync_blobs`.
 *
 * THE COMPARE-AND-SWAP IS ONE STATEMENT. A push carries the version the device last agreed with, and
 * `ON CONFLICT ... WHERE blob_version = baseVersion` lets one of two devices win. No row updated means that the
 * caller lost, and it gets the current version, so it can pull, merge and try again.
 */
import { eq, sql } from 'drizzle-orm';

import type { JsonValue } from '#app/lib/json';
import { getRawDb } from '#drizzle/db';
import { syncBlobs } from '#drizzle/schema';

/**
 * The largest document this service will store, in bytes of its JSON encoding.
 *
 * Two mebibytes, which a heavy reader of the old app reached in years.
 */
export const MAX_BLOB_BYTES = 2 * 1024 * 1024;

/** One stored document, as a pull hands it back. */
export interface StoredBlob {
  blobVersion: number;
  payload: JsonValue;
  createdAt: Date;
}

/** The three outcomes of a push. A conflict is a NORMAL outcome, not a failure. */
export type PutBlobResult =
  | { status: 'accepted'; newVersion: number }
  | { status: 'conflict'; currentVersion: number }
  | { status: 'invalid'; reason: string };

/**
 * The user's current document.
 *
 * @param userId whose document to read.
 * @returns the document, or `null` when this user has never pushed one.
 */
export async function readBlob(userId: number): Promise<StoredBlob | null> {
  const [row] = await getRawDb().select().from(syncBlobs).where(eq(syncBlobs.userId, userId)).limit(1);
  if (!row) return null;
  return { blobVersion: row.blobVersion, payload: row.payload, createdAt: row.createdAt };
}

/**
 * Writes a new version, if and only if the caller is up to date.
 *
 * @param input.userId whose document to write.
 * @param input.baseVersion the version the caller last agreed with. `0` asserts
 *   that this user has no document yet.
 * @param input.payload the document, already parsed from the request body.
 * @param input.sizeBytes the encoded size, measured by the caller that read the body.
 * @returns the accepted version, the current version on a lost race, or a refusal.
 */
export async function putBlobIfVersionMatches(input: {
  userId: number;
  baseVersion: number;
  payload: JsonValue;
  sizeBytes: number;
}): Promise<PutBlobResult> {
  if (!Number.isInteger(input.baseVersion) || input.baseVersion < 0) {
    return { status: 'invalid', reason: 'baseVersion must be a non-negative integer' };
  }
  if (input.sizeBytes > MAX_BLOB_BYTES) {
    return { status: 'invalid', reason: `blob exceeds the maximum of ${MAX_BLOB_BYTES} bytes` };
  }

  const newVersion = input.baseVersion + 1;
  const values = {
    userId: input.userId,
    blobVersion: newVersion,
    payload: input.payload,
    sizeBytes: input.sizeBytes,
  };

  const [row] = await getRawDb()
    .insert(syncBlobs)
    .values(values)
    .onConflictDoUpdate({
      target: syncBlobs.userId,
      set: { blobVersion: newVersion, payload: input.payload, sizeBytes: input.sizeBytes, createdAt: sql`now()` },
      // THE SWAP ITSELF. Without this clause the upsert would overwrite
      // whatever another device committed a millisecond earlier, and that
      // device's unsynced words would be gone with no error anywhere.
      setWhere: eq(syncBlobs.blobVersion, input.baseVersion),
    })
    .returning({ blobVersion: syncBlobs.blobVersion });

  if (row) return { status: 'accepted', newVersion: row.blobVersion };

  // Zero rows means the WHERE above did not match: somebody wrote first. Report
  // the real current version so the caller can merge against it.
  const current = await readBlob(input.userId);
  return { status: 'conflict', currentVersion: current?.blobVersion ?? 0 };
}
