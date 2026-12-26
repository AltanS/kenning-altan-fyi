import { endedAnswer } from '#app/lib/ended-answer.server';

/**
 * `/api/rooms/:id/retry`. It started a billed build of a room.
 * It answers 410 to everybody now. See `ended-answer.server.ts`.
 *
 * The old room page finds no room in the answer and keeps the one it shows.
 */
const answer = (): Response => endedAnswer();

export const loader = answer;
export const action = answer;
