/**
 * The templates of the jobs that have ended. See `operations/ended-jobs.ts`.
 *
 * THE TYPES, THE QUEUES AND THE OPERATIONS KEEP THEIR OLD NAMES. A job that waits
 * from before is found by them.
 */
import type { OperationHandler } from '@sprqvntrs/workflows';

import { ENRICHMENT_QUEUE } from '#app/lib/enrichment/limits';
import { ROOM_QUEUE } from '#app/lib/rooms/limits';
import { EXPLAIN_QUEUE } from '#app/lib/translation/limits';
import { operationHandlers } from '#app/workflows/operations';
import { WORKFLOW_TYPES, type WorkflowTemplateWithHandlers, type WorkflowType } from '#app/workflows/types';

const { ended } = operationHandlers;

/** One small write to the database. */
const TIMEOUT_MS = 30_000;

interface EndedJob {
  type: WorkflowType;
  queue: string;
  stage: string;
  operation: string;
  handler: OperationHandler;
}

function endedTemplate({ type, queue, stage, operation, handler }: EndedJob): WorkflowTemplateWithHandlers {
  return {
    type,
    queue,
    version: '1.0.0',
    description: 'Marks a job of a reader as ended, without a call to a provider',
    stages: [{ name: stage, operations: [{ type: operation, handler, timeout: TIMEOUT_MS, maxAttempts: 1, critical: true }] }],
  };
}

export const endedTemplates: WorkflowTemplateWithHandlers[] = [
  endedTemplate({
    type: WORKFLOW_TYPES.ENRICH_HEADWORD,
    queue: ENRICHMENT_QUEUE,
    stage: 'enrichment',
    operation: 'enrichment.enrich-headword',
    handler: ended.enrichHeadword,
  }),
  endedTemplate({
    type: WORKFLOW_TYPES.EXPLAIN_TERMS,
    queue: EXPLAIN_QUEUE,
    stage: 'explain',
    operation: 'translation.explain-terms',
    handler: ended.explainTerms,
  }),
  endedTemplate({
    type: WORKFLOW_TYPES.SCAFFOLD_VOCAB,
    queue: 'default',
    stage: 'scaffold',
    operation: 'quiz.scaffold-vocab',
    handler: ended.scaffoldVocab,
  }),
  endedTemplate({
    type: WORKFLOW_TYPES.BUILD_ROOM,
    queue: ROOM_QUEUE,
    stage: 'build',
    operation: 'rooms.build-room',
    handler: ended.buildRoom,
  }),
];
