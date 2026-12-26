/**
 * A topic room as the model left it, written straight into the table: nothing in the
 * app writes one any more.
 */
import type { RoomContent } from '../../app/lib/rooms/content';
import type { DictionaryDb } from '../../app/lib/dictionary/queries.server';
import { rooms } from '../../drizzle/schema';

/** A finished document with one group of these German terms, under the ids t1, t2, … */
export function buildRoomContent(terms: string[]): RoomContent {
  return {
    title: 'Copper recycling',
    summary: 'The words for recycling copper.',
    groups: [
      {
        name: 'Group 1',
        terms: terms.map((term, index) => ({
          id: `t${index + 1}`,
          term,
          article: 'das',
          partOfSpeech: 'noun',
          translation: `word ${index + 1}`,
          note: null,
          example: `Das ${term} ist hier.`,
          exampleTranslation: `Word ${index + 1} is here.`,
        })),
      },
    ],
    sentences: [{ id: 's1', sentence: 'Satz 1.', translation: 'Sentence 1.', situation: 'At the yard.' }],
    rules: [],
  };
}

export interface InsertRoomParams {
  userId: number;
  topic: string;
  /** The document of a finished room. Without one the room still waits. */
  content?: RoomContent;
}

/** Writes one room and answers its id. */
export async function insertRoom(db: DictionaryDb, { userId, topic, content }: InsertRoomParams): Promise<string> {
  const [row] = await db
    .insert(rooms)
    .values({
      userId,
      topic,
      topicNormalized: topic,
      termLanguageCode: 'de',
      glossLanguageCode: 'en',
      status: content === undefined ? 'pending' : 'ok',
      content,
      buildDay: '2026-01-01',
      provider: 'openrouter',
      model: 'test-model',
      promptVersion: 1,
    })
    .returning({ id: rooms.id });
  if (!row) throw new Error('could not write the test room');
  return row.id;
}
