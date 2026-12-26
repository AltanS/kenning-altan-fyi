/**
 * The searches that the server still holds, as the carry-over and the word deck of an
 * old tab read them: newest first, capped, and only those of the reader who asks.
 *
 * NOTHING IN THE APP WRITES A ROW ANY MORE, so every row here is written by this file.
 *
 * ISOLATION. Two fixture users per run, deleted in `after`, which cascades onto every
 * row this file wrote.
 *
 * THE PRECONDITION IS A REACHABLE DATABASE. `DB_HOST`, nothing else.
 */
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { searchHistory } from '../../drizzle/schema';
import { closePool, getRawDb, poolInitialized } from '../../drizzle/db';
import { listSearchHistory } from '../../app/models/search-history.server';
import { createTestUserSession, type TestUserSession } from '../fixtures/user-session';

const DB_HOST = process.env.DB_HOST;

const db = getRawDb();

const HOUR_MS = 60 * 60 * 1000;

let reader: TestUserSession | null = null;
let other: TestUserSession | null = null;

/** One German-to-English search of one reader, this many hours ago. */
function row({ userId, query, hoursAgo }: { userId: number; query: string; hoursAgo: number }) {
  return { userId, query, fromLanguage: 'de', toLanguage: 'en', at: new Date(Date.now() - hoursAgo * HOUR_MS) };
}

before(async () => {
  if (!DB_HOST) return;
  reader = await createTestUserSession('history-order');
  other = await createTestUserSession('history-other');
  await db.insert(searchHistory).values([
    row({ userId: reader.userId, query: 'zweitens', hoursAgo: 2 }),
    row({ userId: reader.userId, query: 'zuletzt', hoursAgo: 1 }),
    row({ userId: reader.userId, query: 'zuerst', hoursAgo: 3 }),
    row({ userId: other.userId, query: 'fremd', hoursAgo: 0 }),
  ]);
});

after(async () => {
  if (DB_HOST) {
    await reader?.dispose();
    await other?.dispose();
  }
  await poolInitialized;
  await closePool();
});

describe('the searches of a reader', () => {
  it('come newest first, without those of anybody else', { skip: !DB_HOST ? 'DB_HOST not set' : false }, async () => {
    const rows = await listSearchHistory(reader?.userId ?? 0);
    assert.deepEqual(rows.map(({ query }) => query), ['zuletzt', 'zweitens', 'zuerst']);
  });

  it('come as many as asked for, the newest of them', { skip: !DB_HOST ? 'DB_HOST not set' : false }, async () => {
    const rows = await listSearchHistory(reader?.userId ?? 0, 2);
    assert.deepEqual(rows.map(({ query }) => query), ['zuletzt', 'zweitens']);
  });
});
