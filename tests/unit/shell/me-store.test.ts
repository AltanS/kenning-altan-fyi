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
  /** The server has refused the session, as a sync hears it. */
  refuse: () => void;
  /** The reader has signed out without a network, so the cookie is still there. */
  oweSignOut: () => void;
  times: () => (string | null)[];
}

const ignore = (): void => undefined;
const noNetwork = (): Promise<Response> => Promise.reject(new TypeError('Failed to fetch'));
const answers = (user: typeof READER | null) => (): Promise<Response> => Promise.resolve(Response.json({ user, build: 'abc' }));

const DEVICE_NOW = Date.parse('2026-12-26T12:00:00Z');
const HOUR_MS = 3_600_000;
const withDate = (init: ResponseInit = {}) => (): Promise<Response> =>
  Promise.resolve(Response.json({ user: READER, build: 'abc' }, { ...init, headers: { Date: 'Sat, 26 Dec 2026 14:00:00 GMT' } }));

function openPage(first: () => Promise<Response>): Page {
  let next = first;
  let questions = 0;
  let goOnline = ignore;
  let signOut = ignore;
  let refuse = ignore;
  let isLeaving = false;
  const times: (string | null)[] = [];
  const store = createMeStore({
    fetchMe: () => {
      questions += 1;
      return next();
    },
    now: () => DEVICE_NOW,
    onOnline: (listener) => {
      goOnline = listener;
      return () => undefined;
    },
    onSignedOut: (listener) => {
      signOut = listener;
      return () => undefined;
    },
    onRefused: (listener) => {
      refuse = listener;
      return () => undefined;
    },
    owesSignOut: () => isLeaving,
    learnTime: (answer) => void times.push(answer.headers.get('Date')),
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
    refuse: () => refuse(),
    oweSignOut: () => {
      isLeaving = true;
    },
    times: () => times,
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
    assert.deepEqual(page.store.getSnapshot(), { status: 'known', user: READER, serverOffsetMs: null });
    assert.equal(calls, 1);
  });

  it('knows that nobody is signed in when the server says so', async () => {
    const page = openPage(answers(null));
    page.store.subscribe(ignore);
    await page.settled();
    assert.deepEqual(page.store.getSnapshot(), { status: 'known', user: null, serverOffsetMs: null });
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
      assert.deepEqual(page.store.getSnapshot(), { status: 'unknown', serverOffsetMs: null });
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
    assert.deepEqual(page.store.getSnapshot(), { status: 'known', user: null, serverOffsetMs: null });
    assert.equal(page.questions(), 1);
  });

  it('knows nobody while the cookie of a reader who has signed out is still there', async () => {
    const page = openPage(answers(READER));
    page.oweSignOut();
    page.store.subscribe(ignore);
    await page.settled();
    assert.deepEqual(page.store.getSnapshot(), { status: 'known', user: null, serverOffsetMs: null });
  });

  it('asks again when the server refuses the session, and hears that the account is gone', async () => {
    const page = openPage(answers(READER));
    page.store.subscribe(ignore);
    await page.settled();
    page.answerNext(() => Promise.resolve(Response.json({ user: null, goneUserId: READER.id, build: 'abc' })));
    page.refuse();
    await page.settled();
    assert.equal(page.questions(), 2);
    assert.deepEqual(page.store.getSnapshot(), { status: 'known', user: null, goneUserId: READER.id, serverOffsetMs: null });
    page.signOut();
    assert.deepEqual(page.store.getSnapshot(), { status: 'known', user: null, serverOffsetMs: null });
  });

  it('takes the time from an answer of the app, and not from the page of a proxy', async () => {
    const Date = 'Sat, 26 Dec 2026 12:00:00 GMT';
    const page = openPage(() => Promise.resolve(Response.json({ user: 6 }, { headers: { Date: 'Mon, 01 Jan 2024 00:00:00 GMT' } })));
    page.store.subscribe(ignore);
    await page.settled();
    page.answerNext(() => Promise.resolve(Response.json({ user: READER, build: 'abc' }, { headers: { Date } })));
    page.goOnline();
    await page.settled();
    assert.deepEqual(page.times(), [Date]);
  });

  it('drops an answer that was asked for before the sign-out', async () => {
    const page = openPage(answers(READER));
    page.store.subscribe(ignore);
    page.signOut();
    await page.settled();
    assert.deepEqual(page.store.getSnapshot(), { status: 'known', user: null, serverOffsetMs: null });
  });
});

describe('the clock of the server', () => {
  it('is known with the reader, as the difference to the clock of the device', async () => {
    const page = openPage(withDate());
    page.store.subscribe(ignore);
    await page.settled();
    assert.deepEqual(page.store.getSnapshot(), { status: 'known', user: READER, serverOffsetMs: 2 * HOUR_MS });
  });

  it('is known after a failed answer too, and the reader stays unknown', async () => {
    const page = openPage(withDate({ status: 503 }));
    let calls = 0;
    page.store.subscribe(() => {
      calls += 1;
    });
    await page.settled();
    assert.deepEqual(page.store.getSnapshot(), { status: 'unknown', serverOffsetMs: 2 * HOUR_MS });
    assert.equal(calls, 1, 'a component that plans with it has to hear of it');
  });

  it('stays when the reader signs out, also from an answer that comes after it', async () => {
    const page = openPage(withDate());
    page.store.subscribe(ignore);
    page.signOut();
    assert.deepEqual(page.store.getSnapshot(), { status: 'known', user: null, serverOffsetMs: null });
    await page.settled();
    assert.deepEqual(page.store.getSnapshot(), { status: 'known', user: null, serverOffsetMs: 2 * HOUR_MS });
  });

  it('is not known without a network', async () => {
    const page = openPage(noNetwork);
    page.store.subscribe(ignore);
    await page.settled();
    assert.equal(page.store.getSnapshot().serverOffsetMs, null);
  });
});
