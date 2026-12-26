import { endedAnswer } from '#app/lib/ended-answer.server';

/**
 * `/api/enrichment-request/:headwordId`. The button "Write the explanation", which started a billed run.
 * It answers 410 to everybody now. See `ended-answer.server.ts`.
 *
 * The old card draws this panel as one line that says the notes are not available.
 */
const answer = (): Response =>
  endedAnswer({ state: 'idle', reason: 'not-configured', model: null, from: null, senses: [] });

export const loader = answer;
export const action = answer;
