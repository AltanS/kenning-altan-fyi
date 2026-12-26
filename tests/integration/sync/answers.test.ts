/**
 * The three small endpoints beside the sync: languages of headwords, who is
 * signed in, and whether the packs are on the disk.
 */
import { newReader, read, send } from './harness';

import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';

import { eq } from 'drizzle-orm';
import { RouterContextProvider } from 'react-router';
import { z } from 'zod';

import { LANGS } from '../../../app/lib/lang';
import { CONFIG } from '../../../app/config';
import { setPublicName } from '../../../app/models/user-profiles.server';
import * as meRoute from '../../../app/routes/api.me';
import * as readyRoute from '../../../app/routes/api.ready';
import * as languagesRoute from '../../../app/routes/api.v2.headwords.languages';
import { getRawDb } from '../../../drizzle/db';
import { headwords, sources, users } from '../../../drizzle/schema';
import { refusal } from './schemas';


describe('POST /api/v2/headwords/languages', () => {
  const path = '/api/v2/headwords/languages';
  const languages = z.strictObject({ languages: z.record(z.string(), z.enum(LANGS)) });

  it('names the language of the ids it knows, and leaves out the others', async () => {
    const reader = await newReader();
    const db = getRawDb();
    const [source] = await db
      .insert(sources)
      .values({ slug: 'zz-test', name: 'Test', licence: 'CC0-1.0', attribution: 'Test' })
      .returning();
    if (source === undefined) throw new Error('the source was not stored');
    const words = await db
      .insert(headwords)
      .values(['de', 'tr'].map((languageCode) => ({ languageCode, lemma: 'a', lemmaNormalized: 'a', sourceId: source.id })))
      .returning();
    const ids = [...words.map(({ id }) => id), randomUUID(), 'only on the device', '\u0000'];
    const { body } = await read(await send(languagesRoute, { path, reader, json: { ids } }), languages);
    assert.deepEqual(body.languages, Object.fromEntries(words.map(({ id, languageCode }) => [id, languageCode])));
    assert.deepEqual((await read(await send(languagesRoute, { path, reader, json: { ids: [] } }), languages)).body, { languages: {} });
  });

  it('takes a thousand ids and not one more', async () => {
    const reader = await newReader();
    const ids = Array.from({ length: 1000 }, () => randomUUID());
    assert.equal((await send(languagesRoute, { path, reader, json: { ids } })).status, 200);
    for (const json of [{ ids: [...ids, randomUUID()] }, { ids: 'x' }, {}]) {
      const answer = await read(await send(languagesRoute, { path, reader, json }), refusal);
      assert.deepEqual(answer, { status: 400, body: { error: 'invalid-body' } });
    }
  });
});

async function askMe(cookie?: string) {
  const headers = new Headers(cookie === undefined ? {} : { cookie });
  const request = new Request('https://kenning.test/api/me', { headers });
  const args = { request, url: new URL(request.url), pattern: '/api/me', params: {}, context: new RouterContextProvider() };
  const response = await meRoute.loader(args);
  assert.equal(response.headers.get('Cache-Control'), 'no-store');
  return z
    .strictObject({
      user: z.json(),
      goneUserId: z.number().optional(),
      build: z.string().min(1),
      signUp: z.enum(['open', 'invite']),
    })
    .parse(await response.json());
}

describe('GET /api/me', () => {
  it('names the reader, and nobody without a session', async () => {
    const reader = await newReader();
    const { userId: id, email, cookie } = reader;
    assert.deepEqual((await askMe(cookie)).user, { id, email, name: null, isAdmin: false });
    assert.equal((await askMe()).user, null);
    assert.equal((await askMe(`${cookie}x`)).user, null, 'a cookie that was changed on the way');

    await setPublicName(getRawDb(), { userId: id, publicName: 'Reader' });
    await getRawDb().update(users).set({ isSuperadmin: true }).where(eq(users.id, id));
    assert.deepEqual((await askMe(cookie)).user, { id, email, name: 'Reader', isAdmin: true });
  });

  it('says that an account is gone only when it is, and only to a browser that was signed in to it', async () => {
    const { userId: id, cookie } = await newReader();
    const isSilent = async (sent: string | undefined, why: string) => assert.equal('goneUserId' in (await askMe(sent)), false, why);
    await isSilent(cookie, 'signed in');
    await getRawDb().update(users).set({ emailVerifiedAt: null }).where(eq(users.id, id));
    assert.equal((await askMe(cookie)).user, null);
    await isSilent(cookie, 'not confirmed, so it can sign in again');

    await getRawDb().delete(users).where(eq(users.id, id));
    const { user, goneUserId } = await askMe(cookie);
    assert.deepEqual({ user, goneUserId }, { user: null, goneUserId: id });
    await isSilent(undefined, 'no cookie');
    await isSilent(`${cookie}x`, 'a cookie that was changed on the way');
  });
});

async function askReady() {
  const response = await readyRoute.loader();
  const { ready, problems } = z.object({ ready: z.boolean(), problems: z.array(z.json()) }).parse(await response.json());
  return { status: response.status, ready, problems };
}

describe('GET /api/ready', () => {
  const configured = CONFIG.packs.dir;
  let dir = '';
  before(async () => {
    dir = await mkdtemp(join(tmpdir(), 'kenning-packs-'));
    Object.assign(CONFIG.packs, { dir });
  });
  after(async () => {
    Object.assign(CONFIG.packs, { dir: configured });
    await rm(dir, { recursive: true });
  });

  it('compares the manifest with the files, by name and size', async () => {
    assert.deepEqual(await askReady(), { status: 503, ready: false, problems: [{ problem: 'no-manifest' }] });
    await writeFile(join(dir, 'manifest.json'), '{');
    assert.deepEqual((await askReady()).problems, [{ problem: 'bad-manifest' }]);

    const files = ['whole', 'cut', 'gone'].map((name) => ({ url: `/packs/${name}.bin`, bytes: 4, sha256: '' }));
    await writeFile(join(dir, 'manifest.json'), JSON.stringify({ manifestVersion: 1, packs: [{ id: 'mt', files }] }));
    await writeFile(join(dir, 'whole.bin'), 'four');
    await writeFile(join(dir, 'cut.bin'), 'cut');
    assert.deepEqual(await askReady(), {
      status: 503,
      ready: false,
      problems: [
        { problem: 'wrong-size', url: '/packs/cut.bin', expected: 4, found: 3 },
        { problem: 'missing', url: '/packs/gone.bin' },
      ],
    });

    await writeFile(join(dir, 'cut.bin'), 'full');
    await writeFile(join(dir, 'gone.bin'), 'back');
    assert.deepEqual(await askReady(), { status: 200, ready: true, problems: [] });
  });
});
