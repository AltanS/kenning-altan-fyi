import { ENDED_MESSAGE, endedAnswer } from '#app/lib/ended-answer.server';

/**
 * `/api/v1/transcribe`. It sent a recorded clip to a model and answered with the words.
 * It answers 410 to everybody now. See `ended-answer.server.ts`.
 *
 * The body with the recording is not read. The old microphone button shows the
 * sentence behind `messageKey` from its own copy, so this build has no text for it:
 * transcription is not available, type the word.
 */
const answer = (): Response =>
  endedAnswer({ state: 'refused', message: ENDED_MESSAGE, messageKey: 'voice.serverUnavailable' });

export const loader = answer;
export const action = answer;
