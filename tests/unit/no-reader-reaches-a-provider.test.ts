/**
 * No route that a reader can reach starts a billed run or sends a text to a
 * provider.
 *
 * TWO PROOFS, BECAUSE EACH HAS A HOLE THE OTHER ONE CLOSES.
 *   The first reads the imports. A route that cannot load the provider client, and
 *   cannot load the queue that the worker drains, cannot use either of them, in
 *   whatever branch. Two routes can load them, and both are for the owner only.
 *   The second runs the answers. It holds that the ended routes say 410 without a
 *   look at the request, in a form the old screens read as "it did not work", and
 *   that the one API route refuses an ordinary key before it reads the text.
 *
 * THE WORKER IS NOT IN HERE. It keeps the provider client, for what the owner
 * starts and for jobs that were queued before.
 */
import assert from 'node:assert/strict';
import { beforeEach, describe, it, mock } from 'node:test';
import { RouterContextProvider } from 'react-router';

import { rejectResolution } from '#app/components/translation-pane';
import { ENDED_MESSAGE } from '#app/lib/ended-answer.server';
import { ROUTE_CLASSIFICATION } from '#app/lib/route-classification';
import { roomRetryResponseSchema } from '#app/lib/rooms/view';
import { translationPaneReducer, translationPaneView } from '#app/lib/translation/pane-state';
import { postRecording } from '#app/lib/voice/recorder';
import * as enrichmentRequest from '#app/routes/api.enrichment-request.$headwordId';
import * as enrichmentVote from '#app/routes/api.enrichment-vote';
import * as explain from '#app/routes/api.explain';
import * as explainRetry from '#app/routes/api.explain.retry';
import * as roomRetry from '#app/routes/api.rooms.$id.retry';
import * as phraseRetry from '#app/routes/api.translation-phrase.retry';
import * as translationReject from '#app/routes/api.translation.$headwordId.reject';
import * as translationRetry from '#app/routes/api.translation.$headwordId.retry';
import * as transcribe from '#app/routes/api.v1.transcribe';
import * as browse from '#app/routes/browse.explanations';
import { chainTo, modulesFrom } from './shell/module-graph';
import { servedRoutes } from './shell/route-tree';

/* -------------------------------------------------------------------------- */
/* What a route can load                                                        */
/* -------------------------------------------------------------------------- */

/** The provider client, the package behind it, and the queue whose jobs call it. */
const PAID = [
  '@sprqvntrs/llm',
  'app/lib/llm.ts',
  'app/lib/llm/registry.server.ts',
  '@sprqvntrs/workflows',
  'app/services/workflows.server.ts',
];

/** The two routes that may load them. The cases below hold the gate of each. */
const OWNER_ONLY = ['app/routes/api.v1.translate.ts', 'app/routes/super/llm.tsx'];

const OPERATOR_LAYOUT = 'routes/_super.tsx';

/** Every file React Router can run for a request: the routes, their layouts, and the two files around all of them. */
const routes = servedRoutes();
const routeFiles = [
  ...new Set([
    'app/root.tsx',
    'app/entry.server.tsx',
    ...routes.flatMap(({ file, layouts }) => [file, ...layouts]).map((file) => `app/${file}`),
  ]),
];

/** The chains from one route to something that costs money. */
function paidChains(routeFile: string): string[] {
  const found = modulesFrom(routeFile);
  return PAID.filter((name) => found.has(name)).map((name) => chainTo(name, found));
}

describe('what a route can load', () => {
  it('finds the provider and the queue where they are, so an empty result means something', () => {
    assert.ok(routeFiles.length > 50, `only ${routeFiles.length} route files were found`);
    for (const file of OWNER_ONLY) {
      assert.ok(routeFiles.includes(file), `${file} is not served any more, so it has no place on the list`);
      assert.notDeepEqual(paidChains(file), [], `the walk finds no provider behind ${file}`);
    }
    assert.ok(modulesFrom('worker.ts').has('app/lib/llm/registry.server.ts'), 'the walk must reach the client from the worker');
  });

  it('is never the provider client or the queue, except on the two routes of the owner', () => {
    const offenders = routeFiles.filter((file) => !OWNER_ONLY.includes(file)).flatMap(paidChains);
    assert.deepEqual(offenders, []);
  });

  it('is nothing but the answer itself on a route that has ended', () => {
    const allowed = new Set(['app/lib/ended-answer.server.ts', 'react-router']);
    const others = Object.entries(ROUTE_CLASSIFICATION)
      .filter(([, { access }]) => access === 'ended')
      .flatMap(([file]) => {
        const route = `app/routes/${file}`;
        return [...modulesFrom(route).keys()].filter((name) => name !== route && !allowed.has(name));
      });
    assert.deepEqual(others, []);
  });
});

/* -------------------------------------------------------------------------- */
/* What the ended routes answer                                                 */
/* -------------------------------------------------------------------------- */

const ENDED = {
  'api.enrichment-request.$headwordId.ts': enrichmentRequest,
  'api.enrichment-vote.ts': enrichmentVote,
  'api.explain.retry.ts': explainRetry,
  'api.explain.ts': explain,
  'api.rooms.$id.retry.ts': roomRetry,
  'api.translation-phrase.retry.ts': phraseRetry,
  'api.translation.$headwordId.reject.ts': translationReject,
  'api.translation.$headwordId.retry.ts': translationRetry,
  'api.v1.transcribe.ts': transcribe,
};

describe('a route that has ended', () => {
  it('is on the list below, except the page, which has its own case', () => {
    const files = Object.entries(ROUTE_CLASSIFICATION)
      .filter(([, { access }]) => access === 'ended')
      .map(([file]) => file);
    assert.deepEqual(files.toSorted(), [...Object.keys(ENDED), 'browse.explanations.tsx'].toSorted());
  });

  for (const [file, route] of Object.entries(ENDED)) {
    it(`${file} says 410 and one plain sentence, to a read and to a post`, async () => {
      for (const answer of [route.loader(), route.action()]) {
        assert.equal(answer.status, 410);
        assert.match(answer.headers.get('content-type') ?? '', /^application\/json/);
        assert.equal(answer.headers.get('cache-control'), 'no-store');
        const { error, code } = await answer.json();
        assert.equal(error, ENDED_MESSAGE);
        assert.equal(code, '410');
      }
    });
  }

  it('has a page that throws the 410 its layout draws, and that takes no report', async () => {
    // `data(null, init)` carries its init in a field, which is all this looks at.
    assert.throws(browse.loader, { init: { status: 410, headers: { 'Cache-Control': 'no-store' } } });
    const report = browse.action();
    assert.equal(report.status, 410);
    // The old page says "The report was not sent" for this.
    assert.equal((await report.json()).success, false);
  });
});

/* -------------------------------------------------------------------------- */
/* What an old tab makes of it                                                  */
/* -------------------------------------------------------------------------- */

describe('a tab of an old build', () => {
  it('shows a retry as failed, with its button', async () => {
    const waiting = { panel: { state: 'translating' }, elapsedMs: 0 } as const;
    for (const route of [translationRetry, phraseRetry, explainRetry]) {
      const panel = await route.action().json();
      const next = translationPaneReducer(waiting, { type: 'adopted', panel });
      assert.equal(translationPaneView(next), 'failed');
      assert.equal(panel.canRetry, true);
    }
  });

  it('says that a rejection was not saved, and keeps the control', async () => {
    assert.deepEqual(rejectResolution(await translationReject.action().json()), {
      noticeKey: 'translation.rejectFailed',
      panel: null,
      isDone: false,
    });
  });

  it('gets a whole panel for a word explanation, because the old card reads every field', async () => {
    const { error: _error, code: _code, ...panel } = await enrichmentRequest.action().json();
    assert.deepEqual(panel, { state: 'idle', reason: 'not-configured', model: null, from: null, senses: [] });
  });

  it('counts no vote', async () => {
    assert.equal((await enrichmentVote.action().json()).state, 'invalid');
  });

  it('keeps the room it shows', async () => {
    assert.equal(roomRetryResponseSchema.safeParse(await roomRetry.action().json()).success, false);
  });

  it('tells a reader with a microphone to type the word', async () => {
    const outcome = await postRecording({
      clip: new Blob(['clip'], { type: 'audio/webm' }),
      language: 'de',
      fetchImpl: async () => transcribe.action(),
    });
    assert.deepEqual(outcome, { kind: 'refused', messageKey: 'voice.serverUnavailable' });
  });
});

/* -------------------------------------------------------------------------- */
/* The one API route that can still start a run                                 */
/* -------------------------------------------------------------------------- */

let isSuperadmin = false;
let calls: string[] = [];

mock.module('#drizzle/db', { namedExports: { getRawDb: () => ({}) } });
mock.module('#app/lib/api-auth.server', {
  namedExports: {
    jsonError: (status: number, error: string) => Response.json({ error }, { status }),
    requireApiKey: async () => ({ apiKey: { isSuperadmin } }),
    parseJsonBody: async () => {
      calls.push('body');
      return { q: 'Haus', from: 'de', to: 'en', wait: false };
    },
  },
});
mock.module('#app/lib/translation/translate-request.server', {
  namedExports: {
    resolveTranslateRequest: async () => {
      calls.push('run');
      return { kind: 'word' };
    },
  },
});

const translate = await import('#app/routes/api.v1.translate');

function postTranslate(): Promise<Response> {
  const request = new Request('https://example.invalid/api/v1/translate', { method: 'POST' });
  return translate.action({
    request,
    url: new URL(request.url),
    params: {},
    pattern: '/api/v1/translate',
    context: new RouterContextProvider(),
  });
}

describe('the two routes of the owner', () => {
  beforeEach(() => {
    calls = [];
  });

  it('/api/v1/translate says 410 to an ordinary key and does not read its text', async () => {
    isSuperadmin = false;
    const answer = await postTranslate();
    assert.equal(answer.status, 410);
    assert.equal((await answer.json()).error, ENDED_MESSAGE);
    assert.deepEqual(calls, []);
  });

  it('/api/v1/translate answers a superadmin key', async () => {
    isSuperadmin = true;
    assert.equal((await postTranslate()).status, 200);
    assert.deepEqual(calls, ['body', 'run']);
  });

  it('/super/llm is behind the layout that lets only the owner in', () => {
    const screen = routes.find(({ file }) => file === 'routes/super/llm.tsx');
    assert.ok(screen?.layouts.includes(OPERATOR_LAYOUT));
  });
});
