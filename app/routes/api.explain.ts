import { endedRunAnswer } from '#app/lib/ended-answer.server';

/**
 * `/api/explain`. It reported where the answer to a typed question stood.
 * It answers 410 to everybody now. See `ended-answer.server.ts`.
 */
export const loader = endedRunAnswer;
export const action = endedRunAnswer;
