/**
 * What waited in the queue on the day the readers' runs ended: the worker takes every
 * job, calls no provider, marks its run as ended, and deletes nothing.
 *
 * THE QUEUE AND THE WORKER ARE THE REAL ONES. The payloads are what the app sent
 * before, so they carry no mark of the owner. A key is set and today's budget is free,
 * so nothing but the rule under test stops a call.
 *
 * THE PRECONDITION IS A REACHABLE DATABASE. `DB_HOST`, nothing else.
 *
 * ISOLATION. Every row is under a random id or under the source of this file, and all
 * of them are removed in `after()`.
 */
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { and, eq, inArray, sql } from 'drizzle-orm';

import { ENDED_RUN_ERROR } from '../../app/lib/ended-run';
import type { JsonValue } from '../../app/lib/json';
import { createPendingPhrase } from '../../app/models/phrase-runs.server';
import { createPendingRun } from '../../app/models/translation-runs.server';
import {
  getOrchestrator,
  initializeWorkflows,
  startWorkflowWorker,
  stopOrchestrator,
  stopWorkflowWorker,
} from '../../app/services/workflows.server';
import { WORKFLOW_TYPES } from '../../app/workflows/types';
import { getRawDb, pool } from '../../drizzle/db';
import {
  enrichments,
  explanations,
  phraseTranslations,
  quizScaffoldRuns,
  rooms,
  translationRuns,
  workflows,
} from '../../drizzle/schema';
import { createFakeLlmPort } from '../fixtures/fake-llm-port';
import { insertRoom } from '../fixtures/rooms';
import {
  seedHeadword,
  seedSense,
  setUpTranslationFixture,
  tearDownTranslationFixture,
  type TranslationFixture,
} from '../fixtures/translation-corpus';
import { createTestUserSession, type TestUserSession } from '../fixtures/user-session';

const DB_HOST = process.env.DB_HOST;

const db = getRawDb();

const PAIR = { from: 'es', to: 'tr' } as const;
const COLUMNS = { fromLanguageCode: PAIR.from, toLanguageCode: PAIR.to, provider: 'openrouter', model: 'a-model', promptVersion: 1 };
const ANSWER = { answer: 'kept', terms: [], contrasts: [], pitfalls: [], related: [], references: [] };

const POLL_MS = 250;
const MAX_POLLS = 120;

let fixture: TranslationFixture = {
  sourceId: '',
  generatedSourceId: '',
  fake: createFakeLlmPort(),
  run: '',
  seededHeadwordIds: [],
};
let reader: TestUserSession | null = null;
const workflowIds: string[] = [];
const ids = { headword: '', translation: '', phrase: '', waitingAnswer: '', readyAnswer: '', waitingRoom: '' };

/** Puts one job on the queue as the app did before. The queues refuse a second waiting job with the same key. */
async function send(type: string, context: Record<string, JsonValue>): Promise<void> {
  const started = await getOrchestrator().start({ type, context, singletonKey: randomUUID() });
  workflowIds.push(started.workflowId);
}

async function openJobs(): Promise<number> {
  const rows = await db
    .select({ id: workflows.id })
    .from(workflows)
    .where(and(inArray(workflows.id, workflowIds), sql`${workflows.status} not in ('completed', 'failed')`));
  return rows.length;
}

/** One question of a reader, waiting or answered. */
async function insertQuestion(question: string, answer: JsonValue | null): Promise<string> {
  const status = answer === null ? 'pending' : 'ok';
  const [row] = await db
    .insert(explanations)
    .values({ ...COLUMNS, question, questionNormalized: question, status, answer })
    .returning({ id: explanations.id });
  assert.ok(row);
  return row.id;
}

before(async () => {
  if (!DB_HOST) return;
  fixture = await setUpTranslationFixture('ended');
  reader = await createTestUserSession('ended-jobs');
  const text = `zzended${fixture.run}`;

  ids.headword = await seedHeadword(fixture, { lemma: text, languageCode: PAIR.from, pos: 'noun' });
  await seedSense(fixture, { headwordId: ids.headword, gloss: 'a gloss', glossLanguageCode: 'en' });
  const run = { ...PAIR, promptVersion: 1, provider: 'openrouter', model: 'a-model' };
  ids.translation = await createPendingRun(db, { ...run, headwordId: ids.headword });
  ids.phrase = await createPendingPhrase(db, { ...run, sourceText: text, sourceNormalized: text });
  ids.waitingAnswer = await insertQuestion(`${text} waiting`, null);
  ids.readyAnswer = await insertQuestion(`${text} ready`, ANSWER);
  ids.waitingRoom = await insertRoom(db, { userId: reader.userId, topic: text });
  await db.insert(quizScaffoldRuns).values({ fromLanguageCode: PAIR.from, toLanguageCode: PAIR.to, requestedCount: 24 });

  await initializeWorkflows();
  const job = { ...PAIR, promptVersion: 1 };
  await send(WORKFLOW_TYPES.TRANSLATE_HEADWORD, { ...job, headwordId: ids.headword, runId: ids.translation, rerunReason: null });
  await send(WORKFLOW_TYPES.TRANSLATE_PHRASE, { ...job, sourceNormalized: text, runId: ids.phrase });
  await send(WORKFLOW_TYPES.EXPLAIN_TERMS, { ...job, questionNormalized: `${text} waiting`, runId: ids.waitingAnswer });
  // A job that is delivered again after its answer was written.
  await send(WORKFLOW_TYPES.EXPLAIN_TERMS, { ...job, questionNormalized: `${text} ready`, runId: ids.readyAnswer });
  await send(WORKFLOW_TYPES.ENRICH_HEADWORD, { ...job, headwordId: ids.headword });
  await send(WORKFLOW_TYPES.BUILD_ROOM, { roomId: ids.waitingRoom, attempt: 1 });
  await send(WORKFLOW_TYPES.SCAFFOLD_VOCAB, { ...PAIR, count: 24 });

  await startWorkflowWorker();
  for (let poll = 0; poll < MAX_POLLS && (await openJobs()) > 0; poll += 1) {
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  }
});

after(async () => {
  if (!DB_HOST) {
    await pool.end();
    return;
  }
  await stopWorkflowWorker();
  await stopOrchestrator();
  await db.delete(workflows).where(inArray(workflows.id, workflowIds));
  await db.delete(enrichments).where(eq(enrichments.headwordId, ids.headword));
  await db.delete(phraseTranslations).where(eq(phraseTranslations.id, ids.phrase));
  await db.delete(explanations).where(inArray(explanations.id, [ids.waitingAnswer, ids.readyAnswer]));
  await db.delete(quizScaffoldRuns).where(eq(quizScaffoldRuns.fromLanguageCode, PAIR.from));
  await reader?.dispose();
  await tearDownTranslationFixture(fixture, [ids.translation]);
  await pool.end();
});

describe('the jobs that waited from before', () => {
  it('are all taken from the queue and done, without a call to a provider', { skip: !DB_HOST ? 'DB_HOST not set' : false }, async () => {
    const done = await db.select({ status: workflows.status }).from(workflows).where(inArray(workflows.id, workflowIds));
    assert.deepEqual(done.map(({ status }) => status), Array.from({ length: 7 }, () => 'completed'));
    assert.equal(fixture.fake.callCount, 0);
  });

  it('leave each run as ended, so no screen waits for it', { skip: !DB_HOST ? 'DB_HOST not set' : false }, async () => {
    const found = [
      ...(await db.select().from(translationRuns).where(eq(translationRuns.id, ids.translation))),
      ...(await db.select().from(phraseTranslations).where(eq(phraseTranslations.id, ids.phrase))),
      ...(await db.select().from(explanations).where(eq(explanations.id, ids.waitingAnswer))),
      ...(await db.select().from(rooms).where(eq(rooms.id, ids.waitingRoom))),
      ...(await db.select().from(quizScaffoldRuns).where(eq(quizScaffoldRuns.fromLanguageCode, PAIR.from))),
    ];
    assert.equal(found.length, 5);
    for (const { status, error, finishedAt } of found) {
      assert.deepEqual({ status, error }, { status: 'failed', error: ENDED_RUN_ERROR });
      assert.ok(finishedAt !== null);
    }
    const notes = await db.select().from(enrichments).where(eq(enrichments.headwordId, ids.headword));
    assert.deepEqual(notes.map(({ status, error }) => ({ status, error })), [{ status: 'failed', error: ENDED_RUN_ERROR }]);
  });

  it('take no answer away that is there', { skip: !DB_HOST ? 'DB_HOST not set' : false }, async () => {
    const [ready] = await db.select().from(explanations).where(eq(explanations.id, ids.readyAnswer));
    assert.equal(ready?.status, 'ok');
    assert.deepEqual(ready?.answer, ANSWER);
  });
});
