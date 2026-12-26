import type { DictionaryDb } from '#app/lib/dictionary/queries.server';
import type { RoomRecord } from '#app/models/rooms.server';

import { findLinkableTermIds } from './dictionary-links.server';
import { isRoomRetryable, roomFailureReason, type RoomView } from './view';

/**
 * A row as the poll route answers it, with the dictionary asked which terms it holds.
 */
export async function loadRoomView(db: DictionaryDb, room: RoomRecord, now: Date = new Date()): Promise<RoomView> {
  const content = room.status === 'ok' ? room.content : null;
  const linkableTermIds =
    content === null ? [] : await findLinkableTermIds(db, { content, termLanguage: room.termLanguage });
  return {
    id: room.id,
    topic: room.topic,
    termLanguage: room.termLanguage,
    glossLanguage: room.glossLanguage,
    status: room.status,
    stage: room.stage,
    canRetry: isRoomRetryable(room, now),
    failureReason: roomFailureReason(room),
    content,
    linkableTermIds,
    removedCount: room.removedCount,
  };
}
