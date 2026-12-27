/**
 * What the old app had still to do on the day of the switch: nothing of it runs, and the server starts with or
 * without the old queue.
 *
 * EVERY CASE IS ROLLED BACK. It puts the whole database into the state it needs, and leaves nothing behind.
 */
import { after, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { eq, sql, TransactionRollbackError } from 'drizzle-orm';
import { z } from 'zod';

import { endOldJobs } from '../../app/models/old-jobs.server';
import type { Database } from '../../drizzle/database';
import { closePool, getRawDb } from '../../drizzle/db';
import * as schema from '../../drizzle/schema';

const DB_HOST = process.env.DB_HOST;

const PAIR = { fromLanguageCode: 'de', toLanguageCode: 'tr' };
const MODEL = { provider: 'test', model: 'test', promptVersion: 1 };

after(closePool);

async function rolledBack(work: (tx: Database) => Promise<void>): Promise<void> {
  const run = getRawDb().transaction(async (tx) => {
    await tx.execute(sql`drop schema if exists pgboss cascade`);
    await work(tx);
    tx.rollback();
  });
  await assert.rejects(run, TransactionRollbackError);
}

/** The part of the queue that this is about, as the library of the old app made it: one partition for each queue. */
async function makeOldQueue(tx: Database): Promise<void> {
  await tx.execute(sql.raw(`
    create schema pgboss;
    create type pgboss.job_state as enum ('created', 'retry', 'active', 'completed', 'cancelled', 'failed');
    create table pgboss.job (
      id uuid not null default gen_random_uuid(),
      name text not null,
      data jsonb,
      state pgboss.job_state not null default 'created',
      primary key (name, id)
    ) partition by list (name);
    create table pgboss.job_translation partition of pgboss.job for values in ('translation');
    create table pgboss.job_rooms partition of pgboss.job for values in ('build-room');`));
  await tx.execute(sql.raw(`
    insert into pgboss.job (name, state, data)
    select name, state, '{"runId": "1"}' from unnest(array['translation', 'build-room']) as name,
      unnest(enum_range(null::pgboss.job_state)) as state`));
}

async function jobStates(tx: Database): Promise<string[]> {
  const { rows } = await tx.execute(sql`select distinct state::text as state from pgboss.job`);
  return z.array(z.object({ state: z.string() })).parse(rows).map(({ state }) => state).toSorted();
}

const texts = { question: 'wann', questionNormalized: 'wann' };
const sentence = { sourceText: 'Wo ist das?', sourceNormalized: 'wo ist das' };

/** One run that waits and one that is done, in each of the five tables. */
async function insertRuns(tx: Database): Promise<void> {
  await tx.insert(schema.languages).values([{ code: 'de', name: 'German' }, { code: 'tr', name: 'Turkish' }]).onConflictDoNothing();
  const [source] = await tx.insert(schema.sources).values({ slug: randomUUID(), name: 'Test', licence: 'CC0-1.0', attribution: 'test' }).returning();
  const [user] = await tx.insert(schema.users).values({ email: `${randomUUID()}@example.invalid`, passwordHash: 'x' }).returning();
  assert.ok(source && user);
  const lemma = randomUUID();
  const [headword] = await tx.insert(schema.headwords).values({ languageCode: 'de', lemma, lemmaNormalized: lemma, sourceId: source.id }).returning();
  assert.ok(headword);
  const room = { userId: user.id, topicNormalized: 'tea', termLanguageCode: 'tr', glossLanguageCode: 'de', buildDay: '2026-12-27' };

  await tx.delete(schema.quizScaffoldRuns);
  for (const [status, stage, to] of [['pending', 'writing', 'tr'], ['ok', null, 'es']] as const) {
    await tx.insert(schema.translationRuns).values({ headwordId: headword.id, ...PAIR, ...MODEL, status });
    await tx.insert(schema.phraseTranslations).values({ ...PAIR, ...MODEL, ...sentence, status });
    await tx.insert(schema.explanations).values({ ...PAIR, ...MODEL, ...texts, status });
    await tx.insert(schema.rooms).values({ ...room, ...MODEL, topic: status, topicNormalized: status, status, stage });
    await tx.insert(schema.quizScaffoldRuns).values({ fromLanguageCode: 'de', toLanguageCode: to, requestedCount: 24, status });
  }
}

const RUN_TABLES = {
  translation_runs: schema.translationRuns,
  phrase_translations: schema.phraseTranslations,
  explanations: schema.explanations,
  rooms: schema.rooms,
  quiz_scaffold_runs: schema.quizScaffoldRuns,
};

describe('the jobs of the old app, when the server starts', () => {
  it('are deleted when they wait or run, and their runs are closed', { skip: !DB_HOST ? 'DB_HOST not set' : false }, async () => {
    await rolledBack(async (tx) => {
      await makeOldQueue(tx);
      await insertRuns(tx);
      await endOldJobs(tx);

      assert.deepEqual(await jobStates(tx), ['cancelled', 'completed', 'failed'], 'no worker takes one of these');
      for (const [name, table] of Object.entries(RUN_TABLES)) {
        const waiting = await tx.select({ status: table.status }).from(table).where(eq(table.status, 'pending'));
        assert.deepEqual(waiting, [], name);
        const [closed] = await tx.select().from(table).where(sql`${table.error} like 'ended: %'`);
        assert.ok(closed?.finishedAt, `${name} says when`);
        const done = await tx.select({ error: table.error }).from(table).where(eq(table.status, 'ok'));
        assert.ok(done.length > 0 && done.every(({ error }) => error === null), `${name} keeps what was done`);
      }
    });
  });

  it('are nothing on a database that never had the old app', { skip: !DB_HOST ? 'DB_HOST not set' : false }, async () => {
    await rolledBack(async (tx) => {
      await endOldJobs(tx);
      const { rows } = await tx.execute(sql`select 1 from pg_namespace where nspname = 'pgboss'`);
      assert.deepEqual(rows, [], 'and no queue is made');
    });
  });

  it('stop the server when they cannot be deleted', { skip: !DB_HOST ? 'DB_HOST not set' : false }, async () => {
    await rolledBack(async (tx) => {
      await makeOldQueue(tx);
      await tx.execute(sql`alter table pgboss.job rename column state to status`);
      await assert.rejects(tx.transaction((inner) => endOldJobs(inner)), /state/);
    });
  });
});
