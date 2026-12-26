/**
 * The jobs that only a reader started: study notes, answers to a question, topic
 * rooms, and the starter words of the quiz.
 *
 * NOTHING SENDS THEM ANY MORE. What waited in the queue on the day they ended is
 * still delivered, with the text of a reader behind it. So each handler marks its
 * run as ended and calls nobody. Without a handler the job would fail, and its row
 * would say for ever that it is being worked on.
 */
import type { OperationHandler, OperationResult } from '@sprqvntrs/workflows';

import {
  endEnrichment,
  endExplanation,
  endRoom,
  endScaffoldRun,
} from '#app/models/ended-runs.server';
import {
  buildRoomContextSchema,
  enrichHeadwordContextSchema,
  explainTermsContextSchema,
  scaffoldVocabContextSchema,
} from '#app/workflows/types';
import { getRawDb } from '#drizzle/db';

/** Completed, not failed: the queue delivers a failed job again. */
const ENDED = { status: 'completed', data: { outcome: 'ended', providerCalls: 0 } } as const satisfies OperationResult;

export const enrichHeadwordHandler: OperationHandler = async ({ initialContext }) => {
  await endEnrichment(getRawDb(), enrichHeadwordContextSchema.parse(initialContext));
  return ENDED;
};

export const explainTermsHandler: OperationHandler = async ({ initialContext }) => {
  await endExplanation(getRawDb(), explainTermsContextSchema.parse(initialContext).runId);
  return ENDED;
};

export const buildRoomHandler: OperationHandler = async ({ initialContext }) => {
  await endRoom(getRawDb(), buildRoomContextSchema.parse(initialContext));
  return ENDED;
};

export const scaffoldVocabHandler: OperationHandler = async ({ initialContext }) => {
  await endScaffoldRun(getRawDb(), scaffoldVocabContextSchema.parse(initialContext));
  return ENDED;
};
