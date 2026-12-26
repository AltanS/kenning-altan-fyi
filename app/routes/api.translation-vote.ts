import { endedAnswer } from '#app/lib/ended-answer.server';

/**
 * `/api/translation-vote`. It stored what a reader thought of one translated word.
 * It answers 410 to everybody now. See `ended-answer.server.ts`.
 *
 * On `invalid` the old buttons go back to the vote that was there before.
 */
const answer = (): Response => endedAnswer({ state: 'invalid' });

export const loader = answer;
export const action = answer;
