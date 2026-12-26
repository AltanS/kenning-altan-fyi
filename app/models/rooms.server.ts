/**
 * The rooms that readers asked for while there were some.
 *
 * NO NEW ROOM IS WRITTEN. The rows from before are still read. The one write that is
 * left marks a waiting room as ended, in `ended-runs.server.ts`.
 *
 * THE DATABASE IS A PARAMETER, NEVER AN IMPORT, for the reason
 * `app/models/explanations.server.ts` gives: only the type is imported, so
 * importing this file opens no pool.
 *
 * EVERY READ IS FILTERED BY THE OWNER. A room id alone finds nothing: another
 * reader's id reads exactly like an id that does not exist.
 *
 * NOTHING HERE LOGS. A line from this file could pair a reader with a topic.
 */

import { and, eq } from 'drizzle-orm';
import { z } from 'zod';

import type { DictionaryDb } from '#app/lib/dictionary/queries.server';
import type { JsonValue } from '#app/lib/json';
import { roomContentSchema, type RoomContent } from '#app/lib/rooms/content';
import { ROOM_STAGES, ROOM_STATUSES, type RoomStage, type RoomStatus } from '#app/lib/rooms/view';
import { rooms, type SelectRoom } from '#drizzle/schema';

/** One room row, with its text columns narrowed and its document decoded. */
export interface RoomRecord {
  id: string;
  userId: number;
  topic: string;
  termLanguage: string;
  glossLanguage: string;
  status: RoomStatus;
  stage: RoomStage | null;
  attempt: number;
  buildDay: string;
  /** The document, on an `ok` row whose stored content still decodes. Null otherwise. */
  content: RoomContent | null;
  checkedCount: number | null;
  removedCount: number | null;
  provider: string;
  model: string;
  promptVersion: number;
  /** USD, or null before a run has ended. */
  costUsd: number | null;
  error: string | null;
  createdAt: Date;
  updatedAt: Date;
  finishedAt: Date | null;
}

/** The stored status, narrowed. An unknown value reads as `failed`, which stops a screen waiting forever. */
function toStatus(value: string): RoomStatus {
  const parsed = z.enum(ROOM_STATUSES).safeParse(value);
  return parsed.success ? parsed.data : 'failed';
}

function toStage(value: string | null): RoomStage | null {
  const parsed = z.enum(ROOM_STAGES).safeParse(value);
  return parsed.success ? parsed.data : null;
}

function toContent(value: JsonValue | null): RoomContent | null {
  const parsed = roomContentSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

function toRecord(row: SelectRoom): RoomRecord {
  return {
    id: row.id,
    userId: row.userId,
    topic: row.topic,
    termLanguage: row.termLanguageCode,
    glossLanguage: row.glossLanguageCode,
    status: toStatus(row.status),
    stage: toStage(row.stage),
    attempt: row.attempt,
    buildDay: row.buildDay,
    content: toContent(row.content ?? null),
    checkedCount: row.checkedCount,
    removedCount: row.removedCount,
    provider: row.provider,
    model: row.model,
    promptVersion: row.promptVersion,
    costUsd: row.costUsd === null ? null : Number(row.costUsd),
    error: row.error,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    finishedAt: row.finishedAt,
  };
}

/* -------------------------------------------------------------------------- */
/* The one read, filtered by the owner                                         */
/* -------------------------------------------------------------------------- */

export interface OwnedRoom {
  userId: number;
  roomId: string;
}

/** The condition every single-room reader query uses: this id AND this owner. */
function ownedBy({ userId, roomId }: OwnedRoom) {
  return and(eq(rooms.id, roomId), eq(rooms.userId, userId));
}

/** This reader's room, or null. A malformed id is null too, so it never reaches the `uuid` column. */
export async function getOwnedRoom(db: DictionaryDb, owned: OwnedRoom): Promise<RoomRecord | null> {
  if (!z.uuid().safeParse(owned.roomId).success) return null;
  const found = await db.select().from(rooms).where(ownedBy(owned)).limit(1);
  const row = found[0];
  return row === undefined ? null : toRecord(row);
}
