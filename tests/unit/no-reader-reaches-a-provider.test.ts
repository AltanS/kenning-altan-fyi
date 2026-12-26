/**
 * Nothing that a reader does, or did before, sends a text to a provider: no route
 * they can reach, and no job that still waits in the queue from them.
 *
 * TWO PROOFS, BECAUSE EACH HAS A HOLE THE OTHER ONE CLOSES.
 *   The first reads the imports. A route that cannot load the provider client, and
 *   cannot load the queue that the worker drains, cannot use either of them, in
 *   whatever branch. Two routes can load them, and both are for the owner only. In
 *   the worker, two handlers can load the client.
 *   The second runs the code. It holds that the ended routes say 410 without a
 *   look at the request, in a form the old screens read as "it did not work", that
 *   the one API route refuses an ordinary key before it reads the text, and that
 *   every handler of the worker ends the job of a reader without a call.
 */
import assert from 'node:assert/strict';
import { existsSync, globSync, readFileSync } from 'node:fs';
import { after, before, beforeEach, describe, it, mock } from 'node:test';
import { createMockContext } from '@sprqvntrs/workflows/testing';
import { RouterContextProvider } from 'react-router';

import type { DictionaryDb } from '#app/lib/dictionary/queries.server';
import { ENDED_MESSAGE } from '#app/lib/ended-answer.server';
import { ROUTE_CLASSIFICATION } from '#app/lib/route-classification';
import * as enrichmentRequest from '#app/routes/api.enrichment-request.$headwordId';
import * as enrichmentVote from '#app/routes/api.enrichment-vote';
import * as explain from '#app/routes/api.explain';
import * as explainRetry from '#app/routes/api.explain.retry';
import * as explanationVote from '#app/routes/api.explanation-vote';
import * as roomRetry from '#app/routes/api.rooms.$id.retry';
import * as searchHistory from '#app/routes/api.search-history';
import * as phraseRetry from '#app/routes/api.translation-phrase.retry';
import * as translationVote from '#app/routes/api.translation-vote';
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
  'api.explanation-vote.ts': explanationVote,
  'api.rooms.$id.retry.ts': roomRetry,
  'api.search-history.ts': searchHistory,
  'api.translation-phrase.retry.ts': phraseRetry,
  'api.translation-vote.ts': translationVote,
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

/** The screens of the old build are gone from this repository, so each case names the fields they read. */
describe('a tab of an old build', () => {
  it('shows a retry as failed, with its button', async () => {
    for (const route of [translationRetry, phraseRetry, explainRetry]) {
      const { state, canRetry } = await route.action().json();
      assert.deepEqual({ state, canRetry }, { state: 'failed', canRetry: true });
    }
  });

  it('takes back what it drew on a rejection and on a vote, and says so or stays quiet', async () => {
    for (const route of [translationReject, enrichmentVote, translationVote, explanationVote]) {
      assert.equal((await route.action().json()).state, 'invalid');
    }
  });

  it('gets a whole panel for a word explanation, because the old card reads every field', async () => {
    const { error: _error, code: _code, ...panel } = await enrichmentRequest.action().json();
    assert.deepEqual(panel, { state: 'idle', reason: 'not-configured', model: null, from: null, senses: [] });
  });

  it('keeps the room it shows, because the answer names none', async () => {
    assert.equal('room' in (await roomRetry.action().json()), false);
  });

  it('tells a reader with a microphone to type the word', async () => {
    const { state, messageKey } = await transcribe.action().json();
    assert.deepEqual({ state, messageKey }, { state: 'refused', messageKey: 'voice.serverUnavailable' });
  });

  it('keeps its list of searches, because it empties the list only after an answer that is ok', () => {
    // `store/migrate-legacy.test.ts` runs that hand-over and the start of the new app after it.
    assert.equal(searchHistory.action().ok, false);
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

/* -------------------------------------------------------------------------- */
/* What the worker does with a job that waited                                  */
/* -------------------------------------------------------------------------- */

const PROVIDER = ['@sprqvntrs/llm', 'app/lib/llm.ts', 'app/lib/llm/registry.server.ts'];

/** The two handlers that may call one, for what the owner's key started. */
const OWNER_HANDLERS = [
  'app/workflows/operations/translation/translate-headword.ts',
  'app/workflows/operations/translation/translate-phrase.ts',
];

/** The two functions that mark a job as the owner's. */
const OWNER_ENQUEUES = ['app/lib/translation/enqueue.server.ts', 'app/lib/translation/phrase-enqueue.server.ts'];

describe('what the worker can load', () => {
  it('is the provider through the two handlers of the owner, and no other way', () => {
    for (const handler of OWNER_HANDLERS) {
      assert.ok(existsSync(handler), `${handler} is gone, so it has no place on the list`);
      const found = modulesFrom(handler);
      assert.ok(PROVIDER.some((name) => found.has(name)), `the walk finds no provider behind ${handler}`);
    }
    for (const start of ['worker.ts', 'server.ts']) {
      const others = modulesFrom(start, OWNER_HANDLERS);
      assert.ok(others.has('app/workflows/operations/ended-jobs.ts'), `the walk from ${start} does not reach the handlers`);
      assert.deepEqual(PROVIDER.filter((name) => others.has(name)).map((name) => chainTo(name, others)), []);
    }
  });

  it("is a mark of the owner that only the owner's route can set", () => {
    const writers = globSync(['app/**/*.{ts,tsx}', 'cli/**/*.ts', 'scripts/**/*.ts']).filter((file) =>
      readFileSync(file, 'utf8').includes("startedBy: 'owner'"),
    );
    assert.deepEqual(writers.toSorted(), OWNER_ENQUEUES);

    const starters = routeFiles.filter((file) => {
      const found = modulesFrom(file);
      return OWNER_ENQUEUES.some((name) => found.has(name));
    });
    assert.deepEqual(starters, ['app/routes/api.v1.translate.ts']);
  });
});

const RUN_ID = '3f1d0b5a-0000-4000-8000-000000000001';

/** One job of each type as it was queued while readers started runs, and what it must mark as ended. */
const READER_JOBS = {
  'enrich-headword': {
    payload: { headwordId: 'h1', from: 'de', to: 'en', promptVersion: 1 },
    ends: 'enrichment h1',
  },
  'translate-headword': {
    payload: { headwordId: 'h1', from: 'de', to: 'en', promptVersion: 3, runId: RUN_ID, rerunReason: null },
    ends: `translation ${RUN_ID}`,
  },
  'translate-phrase': {
    payload: { from: 'de', to: 'en', sourceNormalized: 'wo ist das', promptVersion: 1, runId: RUN_ID },
    ends: `phrase ${RUN_ID}`,
  },
  'explain-terms': {
    payload: { from: 'de', to: 'en', questionNormalized: 'kennen oder wissen', promptVersion: 2, runId: RUN_ID },
    ends: `explanation ${RUN_ID}`,
  },
  'quiz.scaffold-vocab': { payload: { from: 'de', to: 'en', count: 24 }, ends: 'scaffold de en' },
  'build-room': { payload: { roomId: RUN_ID, attempt: 1 }, ends: `room ${RUN_ID} 1` },
};

let ended: string[] = [];
let providerCalls = 0;

// EVERYTHING BEFORE THE CALL SAYS YES: a row, an entry, a budget, a key. So the only
// thing that can stop a job here is the rule under test.
mock.module('#app/models/ended-runs.server', {
  namedExports: {
    endTranslationRun: async (_db: DictionaryDb, runId: string) => ended.push(`translation ${runId}`),
    endPhrase: async (_db: DictionaryDb, runId: string) => ended.push(`phrase ${runId}`),
    endExplanation: async (_db: DictionaryDb, runId: string) => ended.push(`explanation ${runId}`),
    endRoom: async (_db: DictionaryDb, job: { roomId: string; attempt: number }) => ended.push(`room ${job.roomId} ${job.attempt}`),
    endScaffoldRun: async (_db: DictionaryDb, job: { from: string; to: string }) => ended.push(`scaffold ${job.from} ${job.to}`),
    endEnrichment: async (_db: DictionaryDb, job: { headwordId: string }) => ended.push(`enrichment ${job.headwordId}`),
  },
});
mock.module('#app/models/app-settings.server', {
  namedExports: { getActiveModel: async () => ({ provider: 'gemini', model: 'a-model', options: {} }) },
});
mock.module('#app/lib/abuse/budget.server', {
  namedExports: { reserve: async () => ({ ok: true }), settle: async () => undefined },
});
mock.module('#app/lib/abuse/rate-limit.server', { namedExports: { recordRejection: async () => undefined } });
mock.module('#app/lib/dictionary/entry.server', {
  namedExports: {
    getEntry: async () => ({ headwordId: 'h1', lemma: 'Haus', languageCode: 'de', pos: 'noun', senses: [] }),
  },
});
mock.module('#app/models/translation-runs.server', {
  namedExports: {
    emptyWrittenRowIds: () => ({ headwords: [], senses: [], senseVersions: [], translations: [] }),
    finishRun: async () => undefined,
    getRun: async () => ({ id: RUN_ID, status: 'pending' }),
  },
});
mock.module('#app/models/phrase-runs.server', {
  namedExports: {
    finishPhrase: async () => undefined,
    getPhrase: async () => ({ id: RUN_ID, status: 'pending', sourceText: 'Wo ist das?' }),
  },
});

const { registry } = await import('#app/lib/llm/registry.server');
const { workflowTemplates } = await import('#app/workflows/templates');

type JobContext = NonNullable<Parameters<typeof createMockContext>[0]>['initialContext'];

/** Runs every operation of one template, as the worker does. */
async function runJob(type: string, initialContext: JobContext) {
  const template = workflowTemplates.find((candidate) => candidate.type === type);
  assert.ok(template !== undefined, `no template for ${type}`);
  const results = [];
  for (const { handler } of template.stages.flatMap(({ operations }) => operations)) {
    results.push(await handler(createMockContext({ initialContext })));
  }
  return results;
}

describe('a job of the worker', () => {
  const key = process.env.OPENROUTER_API_KEY;

  before(() => {
    process.env.OPENROUTER_API_KEY = 'stub-key-not-a-real-credential';
    registry.withProvider({
      complete: async () => {
        providerCalls += 1;
        throw new Error('a call to a provider');
      },
    });
  });

  after(() => {
    registry.withProvider(null);
    delete process.env.OPENROUTER_API_KEY;
    if (key !== undefined) process.env.OPENROUTER_API_KEY = key;
  });

  beforeEach(() => {
    ended = [];
    providerCalls = 0;
  });

  it('is on the list below, whatever its type', () => {
    const types = workflowTemplates.map(({ type }) => type).filter((type) => type !== 'dummy-workflow');
    assert.deepEqual(types.toSorted(), Object.keys(READER_JOBS).toSorted());
  });

  for (const [type, { payload, ends }] of Object.entries(READER_JOBS)) {
    it(`${type} of a reader ends, and calls no provider`, async () => {
      const results = await runJob(type, payload);
      assert.equal(providerCalls, 0);
      assert.deepEqual(ended, [ends]);
      // Completed, because the queue delivers a failed job again.
      assert.deepEqual(results.map(({ status }) => status), ['completed']);
    });
  }

  it('calls one for the owner, so the zeros above mean something', async () => {
    for (const type of ['translate-headword', 'translate-phrase'] as const) {
      await runJob(type, { ...READER_JOBS[type].payload, startedBy: 'owner' });
    }
    assert.equal(providerCalls, 2);
    assert.deepEqual(ended, []);
  });
});
