/**
 * A room that a reader built before: it is read by its owner alone, it links only the
 * words the dictionary holds, and it goes with the account.
 *
 * THIS FILE WRITES two readers, their rooms, and one temporary source per headword, and
 * removes all of them. The lemmas carry a run-unique tail no import produces.
 *
 * THE PRECONDITION IS A REACHABLE DATABASE. `DB_HOST`, nothing else.
 */
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { eq } from 'drizzle-orm';
import { RouterContextProvider } from 'react-router';

import { normalizeForLanguage } from '../../app/lib/dictionary/normalize';
import { roomViewSchema } from '../../app/lib/rooms/view';
import { userContext } from '../../app/middleware/context';
import { loader } from '../../app/routes/api.rooms.$id';
import { headwords, rooms, sources } from '../../drizzle/schema';
import { getRawDb, pool, poolInitialized } from '../../drizzle/db';
import { buildRoomContent, insertRoom } from '../fixtures/rooms';
import { createTestUserSession, type TestUserSession } from '../fixtures/user-session';

const DB_HOST = process.env.DB_HOST;

const db = getRawDb();

const RUN_ID = Math.random().toString(16).slice(2, 10);
const HELD = `Straßenkupfer${RUN_ID}`;
const WITHDRAWN = `Altkupfer${RUN_ID}`;

let owner: TestUserSession | null = null;
let stranger: TestUserSession | null = null;
const sourceIds: string[] = [];

function sessions() {
  assert.ok(owner !== null && stranger !== null, 'the fixture accounts were not created');
  return { owner, stranger };
}

/** One temporary source holding one German headword. */
async function seedHeadword({ lemma, licence }: { lemma: string; licence: string }): Promise<void> {
  const [source] = await db
    .insert(sources)
    .values({ slug: `rooms-access-${lemma}`, name: 'Rooms access test', licence, attribution: 'test' })
    .returning({ id: sources.id });
  assert.ok(source !== undefined, 'the temporary source was not created');
  sourceIds.push(source.id);
  await db.insert(headwords).values({
    languageCode: 'de',
    lemma,
    lemmaNormalized: normalizeForLanguage(lemma, 'de'),
    sourceId: source.id,
  });
}

/** What the route answers this reader for this id, the thrown refusals included. */
async function read({ reader, roomId }: { reader: TestUserSession; roomId: string }): Promise<Response> {
  const context = new RouterContextProvider();
  context.set(userContext, { id: reader.userId, email: reader.email, isSuperadmin: false });
  const request = new Request(`https://kenning.altan.fyi/api/rooms/${roomId}`);
  try {
    return await loader({ request, url: new URL(request.url), params: { id: roomId }, pattern: '/api/rooms/:id', context });
  } catch (cause) {
    assert.ok(cause instanceof Response, String(cause));
    return cause;
  }
}

before(async () => {
  if (!DB_HOST) return;
  await poolInitialized;
  owner = await createTestUserSession('rooms-owner');
  stranger = await createTestUserSession('rooms-stranger');
  await seedHeadword({ lemma: HELD, licence: 'CC0-1.0' });
  // A word from a licence the app does not serve is not found by a search either.
  await seedHeadword({ lemma: WITHDRAWN, licence: 'LicenseRef-not-served' });
});

after(async () => {
  for (const sourceId of sourceIds) {
    await db.delete(headwords).where(eq(headwords.sourceId, sourceId));
    await db.delete(sources).where(eq(sources.id, sourceId));
  }
  if (owner !== null) await owner.dispose();
  if (stranger !== null) await stranger.dispose();
  await pool.end();
});

describe('a room from before', () => {
  it('is read by its owner, with links only for the words the dictionary holds', { skip: !DB_HOST ? 'DB_HOST not set' : false }, async () => {
    const { owner: reader } = sessions();
    const content = buildRoomContent([HELD, WITHDRAWN, 'Gibtesnicht']);
    const roomId = await insertRoom(db, { userId: reader.userId, topic: 'links', content });

    const response = await read({ reader, roomId });

    assert.equal(response.status, 200);
    const view = roomViewSchema.parse(await response.json());
    assert.deepEqual(view.content, content);
    assert.deepEqual(view.linkableTermIds, ['t1']);
  });

  it('answers 404 to another reader, like an id that is not there', { skip: !DB_HOST ? 'DB_HOST not set' : false }, async () => {
    const { owner: mine, stranger: other } = sessions();
    const roomId = await insertRoom(db, { userId: mine.userId, topic: 'carpentry' });

    const refused = await read({ reader: other, roomId });
    const absent = await read({ reader: other, roomId: '00000000-0000-4000-8000-000000000000' });

    assert.equal(refused.status, 404);
    assert.equal(absent.status, 404);
    assert.equal(await refused.text(), await absent.text());
    assert.equal((await read({ reader: mine, roomId })).status, 200, 'the room is there, so the 404 above means something');
  });

  it('answers 404 for an id that is not a room id', { skip: !DB_HOST ? 'DB_HOST not set' : false }, async () => {
    assert.equal((await read({ reader: sessions().owner, roomId: 'nope' })).status, 404);
  });

  it('is removed with the account', { skip: !DB_HOST ? 'DB_HOST not set' : false }, async () => {
    const leaving = await createTestUserSession('rooms-leaving');
    await insertRoom(db, { userId: leaving.userId, topic: 'farewell' });

    await leaving.dispose();

    assert.deepEqual(await db.select().from(rooms).where(eq(rooms.userId, leaving.userId)), []);
  });
});
