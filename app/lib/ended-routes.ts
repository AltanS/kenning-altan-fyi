/**
 * The addresses of the old app that have ended, and what each of them says.
 *
 * A TAB THAT WAS OPEN BEFORE THE SWITCH STILL ASKS HERE. `fields` is what its
 * screen reads for "it did not work": the screen says so in its own words and
 * keeps what the reader has. The old screens are gone from this repository, so
 * a change here has nothing to be checked against except the old build.
 *
 * THE ID IS THE OLD ONE, on purpose. React Router in that tab looks for its answer
 * under the name the route had, and shows an error page when it finds no answer.
 */
import type { JsonObject } from './json';

interface EndedRoute {
  /** The id of the route in the old build. */
  id: string;
  path: string;
  fields: JsonObject;
  /** 410, unless the old screen takes only another status as the end. */
  status?: 404;
}

/** The old panes show a failed run, with their button to try again. */
const FAILED_RUN = { state: 'failed', canRetry: true };

/** The old buttons go back to where they stood, and the pane says that nothing was saved. */
const NOT_SAVED = { state: 'invalid' };

/** The old card reads every field, and draws one line that says the notes are not available. */
const NO_STUDY_NOTES = { state: 'idle', reason: 'not-configured', model: null, from: null, senses: [] };

export const ENDED_ROUTES: readonly EndedRoute[] = [
  { id: 'routes/api.translation.$headwordId', path: '/api/translation/:headwordId', fields: FAILED_RUN },
  { id: 'routes/api.translation.$headwordId.retry', path: '/api/translation/:headwordId/retry', fields: FAILED_RUN },
  { id: 'routes/api.translation.$headwordId.reject', path: '/api/translation/:headwordId/reject', fields: NOT_SAVED },
  { id: 'routes/api.translation-phrase', path: '/api/translation-phrase', fields: FAILED_RUN },
  { id: 'routes/api.translation-phrase.retry', path: '/api/translation-phrase/retry', fields: FAILED_RUN },
  { id: 'routes/api.explain', path: '/api/explain', fields: FAILED_RUN },
  { id: 'routes/api.explain.retry', path: '/api/explain/retry', fields: FAILED_RUN },
  { id: 'routes/api.enrichment.$headwordId', path: '/api/enrichment/:headwordId', fields: NO_STUDY_NOTES },
  { id: 'routes/api.enrichment-request.$headwordId', path: '/api/enrichment-request/:headwordId', fields: NO_STUDY_NOTES },
  { id: 'routes/api.enrichment-vote', path: '/api/enrichment-vote', fields: NOT_SAVED },
  { id: 'routes/api.translation-vote', path: '/api/translation-vote', fields: NOT_SAVED },
  { id: 'routes/api.explanation-vote', path: '/api/explanation-vote', fields: NOT_SAVED },
  // The old page asks every few seconds while a room is being built, and only a 404 ends that. Then it loads
  // itself again, which brings the new app.
  { id: 'routes/api.rooms.$id', path: '/api/rooms/:id', fields: {}, status: 404 },
  { id: 'routes/api.rooms.$id.retry', path: '/api/rooms/:id/retry', fields: {} },
  // The old page goes on with the cards that are on the device.
  { id: 'routes/api.quiz-deck', path: '/api/quiz-deck', fields: {} },
  // An old tab empties its own list of searches only after an answer that is ok. So the list stays in the
  // browser, and the new app takes it over at its next start.
  { id: 'routes/api.search-history', path: '/api/search-history', fields: {} },
  // The microphone button shows its own sentence for this key: type the word.
  {
    id: 'routes/api.v1.transcribe',
    path: '/api/v1/transcribe',
    fields: { state: 'refused', message: 'Transcription is not available.', messageKey: 'voice.serverUnavailable' },
  },
  // For programs with a key, not for a tab.
  { id: 'routes/api.v1.translate', path: '/api/v1/translate', fields: {} },
  { id: 'routes/api.v1.translation-votes', path: '/api/v1/translation-votes', fields: {} },
  { id: 'routes/api.v1.quiz-scaffold', path: '/api/v1/quiz-scaffold', fields: {} },
];
