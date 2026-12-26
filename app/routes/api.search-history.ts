import { endedAnswer } from '#app/lib/ended-answer.server';

/**
 * `/api/search-history`. It stored the searches of a signed-in reader on our server, and a DELETE emptied that list.
 * It answers 410 to everybody now. See `ended-answer.server.ts`.
 *
 * NOTHING IS LOST BY THE REFUSAL. An old tab hands its local list over with one
 * post, and empties the list only after an answer that is ok. After a 410 the list
 * stays in the browser, and the next start of the app takes it into the new store:
 * `tests/unit/store/migrate-legacy.test.ts` holds that.
 */
const answer = (): Response => endedAnswer();

export const loader = answer;
export const action = answer;
