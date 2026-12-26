/**
 * Who is signed in, asked after the page is on the screen.
 *
 * The app is one static document, so it starts without knowing. It paints first
 * and then asks `GET /api/me`.
 *
 * THREE ANSWERS, NOT TWO. A user, nobody, and UNKNOWN. A failed request, a
 * proxy's error page and an answer in another format all mean unknown, and
 * nothing may read that as signed out: the reader of an installed app on a train
 * still has an account. Whoever needs a name while the answer is unknown uses
 * the signed-in hint (`use-effective-user-id.ts`).
 *
 * A KNOWN ANSWER STAYS when a later request fails. It was true a minute ago, and
 * the server still checks the cookie on every request that matters.
 *
 * WHEN IT ASKS. Once for the first component that listens, and again when the
 * network comes back while the answer is unknown. A sign-out that clears the hint
 * is an answer by itself: nobody is signed in. Asking then would be wrong, since
 * the hint goes first and the cookie last. Signing in ends on a new document.
 * It also asks again when the server has refused the session while the page was
 * open: the account may be gone, and only this answer says so (`goneUserId`).
 *
 * A SIGN-OUT WITHOUT A NETWORK leaves the cookie behind. The server then still
 * names the reader, and this store says "nobody" until the cookie is gone.
 *
 * IT GATES NOTHING. It picks which rows a menu shows.
 *
 * THE CLOCK COMES WITH IT. Every answer of a server carries its time, also a
 * failed one, and Practice plans its days with it when the clock of the device is
 * wrong. A kept answer would carry an old time. So the request goes past the
 * browser's cache, and the service worker leaves `/api/` alone, which a test holds.
 */
import { z } from 'zod';

import { readSignedInHint, subscribeSignedInHint } from '#app/lib/auth/signed-in-hint';
import { deviceClock } from '#app/lib/store/clock';
import { owesSignOut } from '#app/lib/sync/client/owed-sign-out';
import { serverOffsetOf } from '#app/lib/tutor/schedule/clock';
import { API_PATHS, type MeAnswer } from './contract';

type Reader = { status: 'unknown' } | ({ status: 'known' } & Pick<MeAnswer, 'user' | 'goneUserId'>);

interface ServerClock {
  /** The server's time minus the device's. `null` until a server has answered. */
  serverOffsetMs: number | null;
}

export type MeState = Reader & ServerClock;

/** Before the first answer. The server and the first render of a page see this too. */
export const NOTHING_KNOWN: MeState = { status: 'unknown', serverOffsetMs: null };

const meAnswerSchema: z.ZodType<MeAnswer> = z.object({
  user: z
    .object({ id: z.number().int().positive(), email: z.string(), name: z.string().nullable(), isAdmin: z.boolean() })
    .nullable(),
  goneUserId: z.number().int().positive().optional(),
  build: z.string(),
});

/** What the store needs from the page around it, so a test can stand in for all of it. */
export interface MePorts {
  fetchMe: () => Promise<Response>;
  /** The clock of the device. */
  now: () => number;
  /** Calls back when the browser says the network is there again. Returns a stop function. */
  onOnline: (listener: () => void) => () => void;
  /** Calls back when the hint was cleared, which only a sign-out does. Returns a stop function. */
  onSignedOut: (listener: () => void) => () => void;
  /** Calls back when the server has refused the session of this page. Returns a stop function. */
  onRefused: (listener: () => void) => () => void;
  /** Whether the reader has signed out while the server could not be told. */
  owesSignOut: () => boolean;
  /** Gets each answer that is surely from our own server, for the clock that stamps the edits. */
  learnTime: (answer: Response) => void;
}

export interface MeStore {
  subscribe: (listener: () => void) => () => void;
  getSnapshot: () => MeState;
}

async function readReader(response: Response): Promise<Reader> {
  if (!response.ok) return { status: 'unknown' };
  try {
    const answer = meAnswerSchema.safeParse(await response.json());
    if (!answer.success) return { status: 'unknown' };
    const { user, goneUserId } = answer.data;
    return { status: 'known', user, ...(goneUserId !== undefined && { goneUserId }) };
  } catch {
    // Not JSON, for example the page of a proxy. It says nothing about the reader.
    return { status: 'unknown' };
  }
}

type Server = Pick<MePorts, 'fetchMe' | 'now' | 'owesSignOut' | 'learnTime'>;

async function askServer({ fetchMe, now, owesSignOut: isLeaving, learnTime }: Server): Promise<MeState> {
  try {
    const response = await fetchMe();
    // Before the body: reading it takes time, and that time would count as a wrong clock.
    const serverOffsetMs = serverOffsetOf({ dateHeader: response.headers.get('date'), deviceNow: now() });
    const reader = await readReader(response);
    if (reader.status === 'unknown') return { ...reader, serverOffsetMs };
    // Only an answer of our own server may set the clock that stamps every edit.
    learnTime(response);
    return { ...reader, user: isLeaving() ? null : reader.user, serverOffsetMs };
  } catch {
    // No network, so no answer and no time.
    return NOTHING_KNOWN;
  }
}

export function createMeStore({ onOnline, onSignedOut, onRefused, ...server }: MePorts): MeStore {
  let state: MeState = NOTHING_KNOWN;
  let hasStarted = false;
  /** Rises with every question and every sign-out, so a slow old answer cannot replace what came after it. */
  let latestQuestion = 0;
  const listeners = new Set<() => void>();

  function settle(answer: MeState): void {
    state = answer;
    for (const listener of listeners) listener();
  }

  async function ask(): Promise<void> {
    latestQuestion += 1;
    const question = latestQuestion;
    const answer = await askServer(server);
    // The time is right whoever is signed in, so it counts even when the rest of the answer does not.
    const serverOffsetMs = answer.serverOffsetMs ?? state.serverOffsetMs;
    if (question === latestQuestion && answer.status === 'known') {
      settle({ ...answer, serverOffsetMs });
      return;
    }
    if (serverOffsetMs !== state.serverOffsetMs) settle({ ...state, serverOffsetMs });
  }

  function forget(): void {
    latestQuestion += 1;
    settle({ status: 'known', user: null, serverOffsetMs: state.serverOffsetMs });
  }

  /** The listeners live as long as the page, like the answer itself. */
  function start(): void {
    if (hasStarted) return;
    hasStarted = true;
    onOnline(() => {
      if (state.status === 'unknown') void ask();
    });
    onSignedOut(forget);
    onRefused(() => void ask());
    void ask();
  }

  return {
    subscribe(listener) {
      listeners.add(listener);
      start();
      return () => {
        listeners.delete(listener);
      };
    },
    getSnapshot: () => state,
  };
}

function watchConnection(listener: () => void): () => void {
  window.addEventListener('online', listener);
  return () => window.removeEventListener('online', listener);
}

function watchSignOut(listener: () => void): () => void {
  return subscribeSignedInHint(() => {
    if (readSignedInHint() === null) listener();
  });
}

function isRefused(): boolean {
  return readSignedInHint()?.pause?.reason === 'expired';
}

/** Once for each refusal. The hint can change again while it says so. */
function watchRefusal(listener: () => void): () => void {
  let wasRefused = isRefused();
  return subscribeSignedInHint(() => {
    const hasBeen = wasRefused;
    wasRefused = isRefused();
    if (wasRefused && !hasBeen) listener();
  });
}

/** The one store of the page. */
export const meStore: MeStore = createMeStore({
  fetchMe: () => fetch(API_PATHS.me, { headers: { Accept: 'application/json' }, cache: 'no-store' }),
  now: Date.now,
  onOnline: watchConnection,
  onSignedOut: watchSignOut,
  onRefused: watchRefusal,
  owesSignOut,
  learnTime: (answer) => deviceClock.learnFrom(answer),
});
