/**
 * Deleting an account deletes everything about that person, in the tables of the old app too.
 *
 * THE TABLES ARE READ FROM THE DATABASE, not from a list. A new table that points at `users`, or a new column
 * that sounds like a person, fails here until somebody has said what happens to it.
 *
 * ONE WORD THAT NOBODY ELSE WRITES stands in every text of the person. After the deletion no table may hold it,
 * except the shared record of old questions, which stays as section 9 of the privacy page says.
 */
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { eq, sql } from 'drizzle-orm';
import { z } from 'zod';

import { deleteAccount } from '../../app/services/auth.server';
import { closePool, getRawDb, poolInitialized } from '../../drizzle/db';
import * as schema from '../../drizzle/schema';

const DB_HOST = process.env.DB_HOST;
const db = getRawDb();

const MARK = `zzperson${randomUUID().slice(0, 8)}`;
const PASSWORD = 'a long enough password';
const DAY = '2026-12-27';
const PAIR = { fromLanguageCode: 'de', toLanguageCode: 'tr' };
const MODEL = { provider: 'test', model: 'test', promptVersion: 1 };

/** The columns that name a person without pointing at `users`. `deleteAccount` empties the first three itself. */
const NAMES_WITHOUT_A_KEY = [
  'app_settings.updated_by',
  'app_settings_audit.actor_email',
  'app_settings_audit.actor_user_id',
  // Somebody who read a course for the owner. It goes with the course.
  'shared_courses.read_by',
  // An open invitation has no account yet. The daily cleaning deletes it.
  'signup_requests.email',
  'users.email',
];

async function rowsOf<T>(query: ReturnType<typeof sql>, row: z.ZodType<T>): Promise<T[]> {
  const { rows } = await db.execute(query);
  return z.array(row).parse(rows);
}

async function insertUser(email: string): Promise<number> {
  const passwordHash = await bcrypt.hash(PASSWORD, 4);
  const [user] = await db.insert(schema.users).values({ email, passwordHash, emailVerifiedAt: new Date() }).returning();
  assert.ok(user);
  return user.id;
}

/** What the votes and the runs hang on. None of it is about a reader. */
async function insertShared() {
  await db.insert(schema.languages).values([{ code: 'de', name: 'German' }, { code: 'tr', name: 'Turkish' }]).onConflictDoNothing();
  const [source] = await db
    .insert(schema.sources)
    .values({ slug: `${randomUUID()}`, name: 'Test', licence: 'CC0-1.0', attribution: 'test' })
    .returning();
  assert.ok(source);
  const sourceId = source.id;
  const lemma = `Prüfwort${randomUUID()}`;
  const [headword] = await db.insert(schema.headwords).values({ languageCode: 'de', lemma, lemmaNormalized: lemma, sourceId }).returning();
  assert.ok(headword);
  const headwordId = headword.id;
  const [one, other] = await db.insert(schema.senses).values([{ headwordId, sourceId }, { headwordId, sourceId }]).returning();
  assert.ok(one && other);
  const [translation] = await db.insert(schema.translations).values({ fromSenseId: one.id, toSenseId: other.id, sourceId }).returning();
  const [enrichment] = await db
    .insert(schema.enrichments)
    .values({ senseId: one.id, headwordId, ...PAIR, ...MODEL, status: 'failed', latencyMs: 1 })
    .returning();
  const [run] = await db.insert(schema.translationRuns).values({ headwordId, ...PAIR, ...MODEL, status: 'ok' }).returning();
  const question = `Question of ${MARK}`;
  const [explanation] = await db
    .insert(schema.explanations)
    .values({ ...PAIR, ...MODEL, question, questionNormalized: question, status: 'ok' })
    .returning();
  assert.ok(translation && enrichment && run && explanation);
  return { translationId: translation.id, enrichmentId: enrichment.id, runId: run.id, explanationId: explanation.id };
}

interface Seed extends Awaited<ReturnType<typeof insertShared>> {
  userId: number;
  strangerId: number;
}

function course({ courseId, userId }: { courseId: string; userId: number }): schema.InsertSharedCourse {
  return {
    courseId,
    version: 1,
    userId,
    lang: 'tr',
    level: 'A1',
    explainIn: 'en',
    title: 'A course',
    goal: 'To order tea',
    bytes: 1,
    licence: 'test',
    licenceAgreedAt: new Date(),
    contentHash: randomUUID(),
    state: 'withdrawn',
  };
}

/** One row of the person for every column that points at `users`. */
const SEEDS = {
  'user_tokens.user_id': ({ userId }) =>
    db.insert(schema.userTokens).values({ userId, kind: 'reset', tokenHash: MARK, expiresAt: new Date() }),
  'mcp_tokens.user_id': ({ userId }) =>
    db.insert(schema.mcpTokens).values({
      userId,
      kind: 'pat',
      label: MARK,
      prefix: 'kn_pat_test',
      tokenHash: `${MARK}-pat`,
      resource: 'https://kenning.altan.fyi/mcp',
      scopes: ['progress:read'],
    }),
  'oauth_codes.user_id': ({ userId }) =>
    db.insert(schema.oauthCodes).values({
      codeHash: `${MARK}-code`,
      userId,
      clientId: 'kn_cli_test',
      clientName: MARK,
      redirectUri: 'https://example.invalid/callback',
      codeChallenge: 'challenge',
      resource: 'https://kenning.altan.fyi/mcp',
      scopes: ['progress:read'],
      expiresAt: new Date(Date.now() + 60_000),
    }),
  'oauth_refresh_tokens.user_id': ({ userId }) =>
    db.insert(schema.oauthRefreshTokens).values({
      familyId: randomUUID(),
      userId,
      clientId: 'kn_cli_test',
      clientName: MARK,
      tokenHash: `${MARK}-refresh`,
      resource: 'https://kenning.altan.fyi/mcp',
      scopes: ['progress:read'],
      expiresAt: new Date(Date.now() + 60_000),
    }),
  'mcp_audit_logs.user_id': ({ userId }) =>
    db.insert(schema.mcpAuditLogs).values({
      userId,
      toolName: 'learner_overview',
      outcome: 'ok',
    }),
  'sync_users.user_id': ({ userId }) => db.insert(schema.syncUsers).values({ userId }),
  'sync_rows.user_id': ({ userId }) =>
    db.insert(schema.syncRows).values({
      userId,
      collection: 'lists',
      rowId: 'l1',
      seq: 1,
      lamport: 1,
      deviceId: 'phone',
      rowUpdatedAt: 1,
      deleted: false,
      payload: { name: MARK },
      payloadBytes: 1,
    }),
  'sync_blobs.user_id': ({ userId }) =>
    db.insert(schema.syncBlobs).values({ userId, blobVersion: 1, payload: { lists: [MARK] }, sizeBytes: 1 }),
  'shared_courses.user_id': ({ userId }) =>
    db.insert(schema.sharedCourses).values({ ...course({ courseId: MARK, userId }), publicName: MARK }),
  'shared_courses.decided_by': ({ userId, strangerId }) =>
    db.insert(schema.sharedCourses).values({ ...course({ courseId: String(strangerId), userId: strangerId }), decidedBy: userId, decidedAt: new Date() }),
  'course_reports.reporter_user_id': ({ userId, strangerId }) =>
    db.insert(schema.courseReports).values({ courseId: String(strangerId), version: 1, reason: 'other', reporterUserId: userId }),
  'user_profiles.user_id': ({ userId }) => db.insert(schema.userProfiles).values({ userId, publicName: MARK, publicNameFolded: MARK }),
  'search_history.user_id': ({ userId }) =>
    db.insert(schema.searchHistory).values({ userId, query: MARK, fromLanguage: 'de', toLanguage: 'tr' }),
  'explanation_asks.user_id': ({ userId }) =>
    db.insert(schema.explanationAsks).values({ userId, question: MARK, questionNormalized: MARK, fromLanguage: 'de', toLanguage: 'tr' }),
  'rooms.user_id': ({ userId }) =>
    db.insert(schema.rooms).values({ userId, topic: MARK, topicNormalized: MARK, termLanguageCode: 'tr', glossLanguageCode: 'de', status: 'ok', buildDay: DAY, ...MODEL }),
  'room_build_days.user_id': ({ userId }) => db.insert(schema.roomBuildDays).values({ userId, day: DAY, builds: 1 }),
  'enrichment_votes.account_id': ({ userId, enrichmentId }) =>
    db.insert(schema.enrichmentVotes).values({ accountId: userId, enrichmentId, value: 1 }),
  'translation_votes.account_id': ({ userId, translationId }) =>
    db.insert(schema.translationVotes).values({ accountId: userId, translationId, value: 1 }),
  'explanation_votes.account_id': ({ userId, explanationId }) =>
    db.insert(schema.explanationVotes).values({ accountId: userId, explanationId, value: 1 }),
  'explanation_authorship.user_id': ({ userId, explanationId }) => db.insert(schema.explanationAuthorship).values({ userId, explanationId }),
  'explanation_reports.account_id': ({ userId, explanationId }) =>
    db.insert(schema.explanationReports).values({ accountId: userId, explanationId, reason: MARK }),
  'explanation_moderation.hidden_by_user_id': ({ userId }) =>
    db.insert(schema.explanationModeration).values({ ...PAIR, questionNormalized: randomUUID(), hiddenByUserId: userId }),
  'translation_rejections.account_id': ({ userId, runId }) => db.insert(schema.translationRejections).values({ accountId: userId, runId }),
} satisfies Record<string, (seed: Seed) => PromiseLike<object>>;

/** Each column that points at `users`, as `table.column`. */
async function columnsWithAKey(): Promise<string[]> {
  const query = sql`
    select c.conrelid::regclass || '.' || a.attname as name
    from pg_constraint c join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any(c.conkey)
    where c.contype = 'f' and c.confrelid = 'public.users'::regclass`;
  return (await rowsOf(query, z.object({ name: z.string() }))).map(({ name }) => name);
}

async function tablesWith(text: string): Promise<string[]> {
  const query = sql`select table_name as name from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE'`;
  const tables = (await rowsOf(query, z.object({ name: z.string() }))).map(({ name }) => name);
  const found: string[] = [];
  for (const table of tables) {
    const hits = await db.execute(sql`select 1 from ${sql.identifier(table)} t where to_jsonb(t)::text like ${`%${text}%`} limit 1`);
    if (hits.rows.length > 0) found.push(table);
  }
  return found.toSorted();
}

/** How many rows name the person in one column. */
async function countIn(name: string, userId: number): Promise<number> {
  const [table = '', column = ''] = name.split('.');
  const { rows } = await db.execute(sql`select 1 from ${sql.identifier(table)} where ${sql.identifier(column)}::text = ${String(userId)}`);
  return rows.length;
}

describe('deleting an account', () => {
  let userId = 0;
  let strangerId = 0;

  before(async () => {
    if (!DB_HOST) return;
    await poolInitialized;
    userId = await insertUser(`${MARK}@example.invalid`);
    strangerId = await insertUser(`zzstranger${randomUUID().slice(0, 8)}@example.invalid`);
    const seed = { userId, strangerId, ...(await insertShared()) };
    for (const insert of Object.values(SEEDS)) await insert(seed);
    await db.insert(schema.appSettings).values({ key: MARK.replace('person', ''), value: 1, updatedBy: String(userId) });
    await db.insert(schema.appSettingsAudit).values({ key: 'test', after: 1, actorUserId: String(userId), actorEmail: `${MARK}@example.invalid` });
  });

  after(async () => {
    if (DB_HOST) {
      await db.delete(schema.explanations).where(eq(schema.explanations.question, `Question of ${MARK}`));
      await db.delete(schema.appSettings).where(eq(schema.appSettings.key, MARK.replace('person', '')));
      for (const id of [userId, strangerId]) await db.delete(schema.users).where(eq(schema.users.id, id));
    }
    await closePool();
  });

  it('is tested for every column that names a person', { skip: !DB_HOST ? 'DB_HOST not set' : false }, async () => {
    const withKey = await columnsWithAKey();
    assert.deepEqual(Object.keys(SEEDS).toSorted(), withKey.toSorted(), 'say in SEEDS what a new table holds about a person');

    const query = sql`
      select table_name || '.' || column_name as name from information_schema.columns
      where table_schema = 'public' and column_name ~ '(^|_)(user|account|owner|author|actor|reader|email|by)(_id|_email)?$'`;
    const named = (await rowsOf(query, z.object({ name: z.string() }))).map(({ name }) => name);
    assert.deepEqual(named.filter((name) => !withKey.includes(name)).toSorted(), NAMES_WITHOUT_A_KEY);
  });

  it('changes nothing with a wrong password', { skip: !DB_HOST ? 'DB_HOST not set' : false }, async () => {
    const holding = await tablesWith(MARK);
    assert.ok(holding.length >= 12, `the word stands only in ${holding.join(', ')}`);
    assert.deepEqual(await deleteAccount({ userId, password: 'not this one' }), { status: 'wrong-password' });
    assert.deepEqual(await tablesWith(MARK), holding);
    for (const name of [...Object.keys(SEEDS), 'app_settings.updated_by', 'app_settings_audit.actor_user_id']) {
      assert.equal(await countIn(name, userId), 1, `${name} has no row to delete, so the next case proves nothing`);
    }
  });

  it('leaves no row, no name and no text of that person', { skip: !DB_HOST ? 'DB_HOST not set' : false }, async () => {
    assert.deepEqual(await deleteAccount({ userId, password: PASSWORD }), { status: 'ok' });
    for (const name of [...Object.keys(SEEDS), 'app_settings.updated_by', 'app_settings_audit.actor_user_id', 'users.id']) {
      assert.equal(await countIn(name, userId), 0, name);
    }
    assert.deepEqual(await tablesWith(MARK), ['explanations'], 'only the shared record keeps the question, without a name');
  });

  it('leaves the course of somebody else, and the report about it', { skip: !DB_HOST ? 'DB_HOST not set' : false }, async () => {
    assert.equal(await countIn('shared_courses.user_id', strangerId), 1);
    const reports = await db.select().from(schema.courseReports).where(eq(schema.courseReports.courseId, String(strangerId)));
    assert.deepEqual(reports.map(({ reporterUserId }) => reporterUserId), [null]);
  });
});
