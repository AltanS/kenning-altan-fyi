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
 * open: the account may be gone, and only this answer says so (`goneUserId`). And
 * when the reader has signed in in another tab, or this one would go on saying
 * that nobody is here.
 *
 * A SIGN-OUT WITHOUT A NETWORK leaves the cookie behind. The server then still
 * names the reader, and this store says "nobody" until the cookie is gone.
 *
 * IT GATES NOTHING. It picks which rows a menu shows.
 *
 * THE CLOCK COMES WITH IT. Every answer of our server carries its time, and the
 * clock of the device learns from it (`app/lib/store/clock.ts`). A kept answer
 * would carry an old time. So the request goes past the browser's cache, and the
 * service worker leaves `/api/` alone, which a test holds.
 */
import { z } from 'zod';

import { readSignedInHint, subscribeSignedInHint } from '#app/lib/auth/signed-in-hint';
import { deviceClock } from '#app/lib/store/clock';
import { owesSignOut } from '#app/lib/sync/client/owed-sign-out';
import { API_PATHS, type MeAnswer, type SignUpMode } from './contract';

type Reader = { status: 'unknown' } | ({ status: 'known' } & Pick<MeAnswer, 'user' | 'goneUserId'>);

interface Door {
  /** Whether anybody can make an account now. `null` until our server has said it. */
  signUp: SignUpMode | null;
}

export type MeState = Reader & Door;

/** Before the first answer. The server and the first render of a page see this too. */
export const NOTHING_KNOWN: MeState = { status: 'unknown', signUp: null };

const meAnswerSchema = z.object({
  user: z
    .object({ id: z.number().int().positive(), email: z.string(), name: z.string().nullable(), isAdmin: z.boolean() })
    .nullable(),
  goneUserId: z.number().int().positive().optional(),
  build: z.string(),
  // A server of the build before says nothing about it.
  signUp: z.enum(['open', 'invite']).nullable().default(null),
});

/** What the store needs from the page around it, so a test can stand in for all of it. */
export interface MePorts {
  fetchMe: () => Promise<Response>;
  /** Calls back when the browser says the network is there again. Returns a stop function. */
  onOnline: (listener: () => void) => () => void;
  /** Calls back when the hint was cleared, which only a sign-out does. Returns a stop function. */
  onSignedOut: (listener: () => void) => () => void;
  /** Calls back when the session of this browser has ended, or a new one is there. Returns a stop function. */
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

async function readAnswer(response: Response): Promise<MeState> {
  if (!response.ok) return NOTHING_KNOWN;
  try {
    const answer = meAnswerSchema.safeParse(await response.json());
    if (!answer.success) return NOTHING_KNOWN;
    const { user, goneUserId, signUp } = answer.data;
    return { status: 'known', user, signUp, ...(goneUserId !== undefined && { goneUserId }) };
  } catch {
    // Not JSON, for example the page of a proxy. It says nothing about the reader.
    return NOTHING_KNOWN;
  }
}

type Server = Pick<MePorts, 'fetchMe' | 'owesSignOut' | 'learnTime'>;

async function askServer({ fetchMe, owesSignOut: isLeaving, learnTime }: Server): Promise<MeState> {
  try {
    const response = await fetchMe();
    const answer = await readAnswer(response);
    if (answer.status === 'unknown') return answer;
    // Only an answer of our own server may set the clock that stamps every edit.
    learnTime(response);
    return { ...answer, user: isLeaving() ? null : answer.user };
  } catch {
    // No network, so no answer.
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
    if (question === latestQuestion && answer.status === 'known') settle(answer);
  }

  function forget(): void {
    latestQuestion += 1;
    settle({ status: 'known', user: null, signUp: state.signUp });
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

/** null: nobody is signed in here, because they signed out or never were. */
function sessionOfHint(): 'open' | 'ended' | null {
  const hint = readSignedInHint();
  if (hint === null) return null;
  return hint.pause?.reason === 'expired' ? 'ended' : 'open';
}

/** Once for each change. After a sign-out there is no question: the cookie goes last, so the answer would be wrong. */
function watchSession(listener: () => void): () => void {
  let known = sessionOfHint();
  return subscribeSignedInHint(() => {
    const before = known;
    known = sessionOfHint();
    if (known !== before && known !== null) listener();
  });
}

/** The one store of the page. */
export const meStore: MeStore = createMeStore({
  fetchMe: () => fetch(API_PATHS.me, { headers: { Accept: 'application/json' }, cache: 'no-store' }),
  onOnline: watchConnection,
  onSignedOut: watchSignOut,
  onRefused: watchSession,
  owesSignOut,
  learnTime: (answer) => deviceClock.learnFrom(answer),
});
