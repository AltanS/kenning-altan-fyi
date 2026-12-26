/**
 * Operation Handlers
 *
 * Structured export of all operation handlers for use in workflow templates.
 * This structure enables easy navigation from template to handler.
 *
 * Usage in templates:
 * ```typescript
 * import { operationHandlers } from '../operations';
 *
 * operations: [
 *   {
 *     type: 'dummy.log-start',
 *     handler: operationHandlers.dummy.logStart,
 *   },
 * ]
 * ```
 */

import { logStartHandler, processDataHandler, generateReportHandler } from './dummy';
import { buildRoomHandler, enrichHeadwordHandler, explainTermsHandler, scaffoldVocabHandler } from './ended-jobs';
import { translateHeadwordHandler, translatePhraseHandler } from './translation';

/**
 * Structured operation handlers organized by domain.
 * Mirrors the stage/operation hierarchy for easy discovery.
 */
export const operationHandlers = {
  dummy: {
    logStart: logStartHandler,
    processData: processDataHandler,
    generateReport: generateReportHandler,
  },
  translation: {
    translateHeadword: translateHeadwordHandler,
    translatePhrase: translatePhraseHandler,
  },
  ended: {
    enrichHeadword: enrichHeadwordHandler,
    explainTerms: explainTermsHandler,
    scaffoldVocab: scaffoldVocabHandler,
    buildRoom: buildRoomHandler,
  },
} as const;

// Re-export individual handlers for direct access if needed
export { logStartHandler, processDataHandler, generateReportHandler } from './dummy';
export { buildRoomHandler, enrichHeadwordHandler, explainTermsHandler, scaffoldVocabHandler } from './ended-jobs';
export { translateHeadwordHandler, translatePhraseHandler } from './translation';
