import { endedAnswer } from '#app/lib/ended-answer.server';

/**
 * `/api/translation/:headwordId/reject`. "This translation is wrong", which could order a billed second run.
 * It answers 410 to everybody now. See `ended-answer.server.ts`.
 *
 * `invalid` is what the old pane shows as "not saved, try again".
 */
const answer = (): Response => endedAnswer({ state: 'invalid' });

export const loader = answer;
export const action = answer;
