import { endedRunAnswer } from '#app/lib/ended-answer.server';

/**
 * `/api/translation/:headwordId/retry`. It started a billed run for one word.
 * It answers 410 to everybody now. See `ended-answer.server.ts`.
 */
export const loader = endedRunAnswer;
export const action = endedRunAnswer;
