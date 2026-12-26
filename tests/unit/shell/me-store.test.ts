/**
 * Who is signed in, as the app knows it.
 *
 * THE GUARANTEE. "The server did not answer" and "the server says nobody" are two
 * different things, and only the second one may take a reader's rows away or
 * confirm the signed-in hint. It used to be a flag on the root loader's data
 * (`isOfflineFallback`). The root has no loader any more, so it lives here.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { createMeStore, type MeStore } from '#app/lib/shell/me-store';

const READER = { id: 6, email: 'reader@example.test', name: null, isAdmin: false };

interface Page {
  store: MeStore;
  /** Lets the open question end. */
  settled: () => Promise<void>;
  questions: () => number;
  answerNext: (answer: () => Promise<Response>) => void;
  goOnline: () => void;
  signOut: () => void;
}

const ignore = (): void => undefined;
const noNetwork = (): Promise<Response> => Promise.reject(new TypeError('Failed to fetch'));
const answers = (user: typeof READER | null) => (): Promise<Response> => Promise.resolve(Response.json({ user, build: 'abc' }));

function openPage(first: () => Promise<Response>): Page {
  let next = first;
  let questions = 0;
  let goOnline = ignore;
  let signOut = ignore;
  const store = createMeStore({
    fetchMe: () => {
      questions += 1;
      return next();
    },
    onOnline: (listener) => {
      goOnline = listener;
      return () => undefined;
    },
    onSignedOut: (listener) => {
      signOut = listener;
      return () => undefined;
    },
  });
  return {
    store,
    settled: () => new Promise((resolve) => setImmediate(resolve)),
    questions: () => questions,
    answerNext: (answer) => {
      next = answer;
    },
    goOnline: () => goOnline(),
    signOut: () => signOut(),
  };
}

describe('the me store', () => {
  it('asks nothing until a component listens, and then only once', async () => {
    const page = openPage(answers(READER));
    assert.equal(page.questions(), 0);
    page.store.subscribe(ignore);
    page.store.subscribe(ignore);
    await page.settled();
    assert.equal(page.questions(), 1);
  });

  it('knows the reader that the server names', async () => {
    const page = openPage(answers(READER));
    let calls = 0;
    page.store.subscribe(() => {
      calls += 1;
    });
    await page.settled();
    assert.deepEqual(page.store.getSnapshot(), { status: 'known', user: READER });
    assert.equal(calls, 1);
  });

  it('knows that nobody is signed in when the server says so', async () => {
    const page = openPage(answers(null));
    page.store.subscribe(ignore);
    await page.settled();
    assert.deepEqual(page.store.getSnapshot(), { status: 'known', user: null });
  });

  const failures = {
    'no network': noNetwork,
    'a server error': () => Promise.resolve(new Response('no', { status: 503 })),
    'a body that is not JSON': () => Promise.resolve(new Response('<html>')),
    'a body of another shape': () => Promise.resolve(Response.json({ user: 6 })),
  } satisfies Record<string, () => Promise<Response>>;
  for (const [name, failure] of Object.entries(failures)) {
    it(`reads ${name} as unknown, never as signed out`, async () => {
      const page = openPage(failure);
      page.store.subscribe(ignore);
      await page.settled();
      assert.deepEqual(page.store.getSnapshot(), { status: 'unknown' });
    });
  }

  it('asks again when the network comes back, and not when it already knows', async () => {
    const page = openPage(noNetwork);
    page.store.subscribe(ignore);
    await page.settled();
    page.answerNext(answers(READER));
    page.goOnline();
    await page.settled();
    assert.equal(page.store.getSnapshot().status, 'known');
    page.goOnline();
    await page.settled();
    assert.equal(page.questions(), 2);
  });

  it('knows nobody after a sign-out, without a question', async () => {
    const page = openPage(answers(READER));
    page.store.subscribe(ignore);
    await page.settled();
    page.signOut();
    assert.deepEqual(page.store.getSnapshot(), { status: 'known', user: null });
    assert.equal(page.questions(), 1);
  });

  it('drops an answer that was asked for before the sign-out', async () => {
    const page = openPage(answers(READER));
    page.store.subscribe(ignore);
    page.signOut();
    await page.settled();
    assert.deepEqual(page.store.getSnapshot(), { status: 'known', user: null });
  });
});
