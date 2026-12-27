/**
 * The addresses of the old app that have ended: what they say, and what a tab of the old build makes of it.
 *
 * The screens of that build are gone from this repository, so each case names the fields they read. They run
 * through the real routing table and the real handler of React Router, because the answer hangs on the address.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createStaticHandler, type DataRouteObject } from 'react-router';
import { z } from 'zod';

import { ENDED_ROUTES } from '#app/lib/ended-routes';
import { action, loader } from '#app/routes/api.ended';
import * as browse from '#app/routes/browse.explanations';
import routes from '../../app/routes';
import { modulesFrom } from './shell/module-graph';

const ENDED_FILE = 'routes/api.ended.ts';

const served: DataRouteObject[] = routes
  .filter(({ file }) => file === ENDED_FILE)
  .map(({ id = '', path }) => ({ id, path, loader, action }));
const handler = createStaticHandler(served);

const answerSchema = z.looseObject({ error: z.string(), code: z.string() });

/** What one address answers, with the parts of the address filled in. */
async function ask(path: string, method: 'GET' | 'POST' = 'POST') {
  const url = `https://kenning.example${path.replaceAll(/:\w+/g, 'some-id')}`;
  const response: Response = await handler.queryRoute(new Request(url, { method }));
  return { response, body: answerSchema.parse(await response.json()) };
}

describe('an address that has ended', () => {
  it('is served for each one of the list, and under the name that the old build knows', () => {
    assert.deepEqual(served.map(({ id, path }) => ({ id, path })), ENDED_ROUTES.map(({ id, path }) => ({ id, path })));
    assert.ok(served.length > 15);
  });

  for (const { path, status = 410 } of ENDED_ROUTES) {
    it(`${path} says ${status} and one plain sentence, to a read and to a post`, async () => {
      for (const method of ['GET', 'POST'] as const) {
        const { response, body } = await ask(path, method);
        assert.equal(response.status, status);
        assert.match(response.headers.get('content-type') ?? '', /^application\/json/);
        assert.equal(response.headers.get('cache-control'), 'no-store', 'the old version is the way back, so no browser may keep this');
        assert.match(body.error, /has ended/);
        assert.equal(body.code, String(status));
      }
    });
  }

  it('loads nothing that could store, count or send on what somebody posts', () => {
    const allowed = ['app/routes/api.ended.ts', 'app/lib/ended-answer.server.ts', 'app/lib/ended-routes.ts'];
    assert.deepEqual([...modulesFrom('app/routes/api.ended.ts').keys()].toSorted(), allowed.toSorted());
  });

  it('does not pass for another address that is served by the same file', () => {
    assert.throws(() => action({ pattern: '/api/something' }), /not in ENDED_ROUTES/);
  });
});

describe('a tab of the old build', () => {
  it('shows a run as failed, with its button', async () => {
    const paths = ['/api/translation/:headwordId', '/api/translation/:headwordId/retry', '/api/translation-phrase', '/api/translation-phrase/retry', '/api/explain', '/api/explain/retry'];
    for (const path of paths) {
      const { state, canRetry } = (await ask(path)).body;
      assert.deepEqual({ state, canRetry }, { state: 'failed', canRetry: true }, path);
    }
  });

  it('takes back what it drew on a rejection and on a vote', async () => {
    for (const path of ['/api/translation/:headwordId/reject', '/api/enrichment-vote', '/api/translation-vote', '/api/explanation-vote']) {
      assert.equal((await ask(path)).body.state, 'invalid', path);
    }
  });

  it('gets a whole panel for a word explanation, because the old card reads every field', async () => {
    for (const path of ['/api/enrichment/:headwordId', '/api/enrichment-request/:headwordId']) {
      const { error: _error, code: _code, ...panel } = (await ask(path)).body;
      assert.deepEqual(panel, { state: 'idle', reason: 'not-configured', model: null, from: null, senses: [] });
    }
  });

  it('stops asking for a room that is being built, which only a 404 does', async () => {
    assert.equal((await ask('/api/rooms/:id', 'GET')).response.status, 404);
  });

  it('keeps the room it shows after "Try again", because the answer names none', async () => {
    assert.equal('room' in (await ask('/api/rooms/:id/retry')).body, false);
  });

  it('tells a reader with a microphone to type the word', async () => {
    const { state, messageKey } = (await ask('/api/v1/transcribe')).body;
    assert.deepEqual({ state, messageKey }, { state: 'refused', messageKey: 'voice.serverUnavailable' });
  });

  it('keeps its list of searches, because it empties the list only after an answer that is ok', async () => {
    // `store/migrate-legacy.test.ts` runs that hand-over and the start of the new app after it.
    assert.equal((await ask('/api/search-history')).response.ok, false);
  });
});

describe('the pages of public questions', () => {
  it('say 410, which their layout draws, and take no report', async () => {
    // `data(null, init)` carries its init in a field, which is all this looks at.
    assert.throws(browse.loader, { init: { status: 410, headers: { 'Cache-Control': 'no-store' } } });
    const report = browse.action();
    assert.equal(report.status, 410);
    // The old page says "The report was not sent" for this.
    assert.equal((await report.json()).success, false);
  });
});
