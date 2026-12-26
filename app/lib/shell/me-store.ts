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
 *
 * IT GATES NOTHING. It picks which rows a menu shows.
 */
import { z } from 'zod';

import { readSignedInHint, subscribeSignedInHint } from '#app/lib/auth/signed-in-hint';
import { API_PATHS, type MeAnswer } from './contract';

export type MeState = { status: 'unknown' } | { status: 'known'; user: MeAnswer['user'] };

const UNKNOWN: MeState = { status: 'unknown' };

const meAnswerSchema: z.ZodType<MeAnswer> = z.object({
  user: z
    .object({ id: z.number().int().positive(), email: z.string(), name: z.string().nullable(), isAdmin: z.boolean() })
    .nullable(),
  build: z.string(),
});

/** What the store needs from the page around it, so a test can stand in for all of it. */
export interface MePorts {
  fetchMe: () => Promise<Response>;
  /** Calls back when the browser says the network is there again. Returns a stop function. */
  onOnline: (listener: () => void) => () => void;
  /** Calls back when the hint was cleared, which only a sign-out does. Returns a stop function. */
  onSignedOut: (listener: () => void) => () => void;
}

export interface MeStore {
  subscribe: (listener: () => void) => () => void;
  getSnapshot: () => MeState;
}

async function askServer(fetchMe: MePorts['fetchMe']): Promise<MeState> {
  try {
    const response = await fetchMe();
    if (!response.ok) return UNKNOWN;
    const answer = meAnswerSchema.safeParse(await response.json());
    return answer.success ? { status: 'known', user: answer.data.user } : UNKNOWN;
  } catch {
    // No network, or a body that is not JSON. Neither says anything about the reader.
    return UNKNOWN;
  }
}

export function createMeStore({ fetchMe, onOnline, onSignedOut }: MePorts): MeStore {
  let state: MeState = UNKNOWN;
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
    const answer = await askServer(fetchMe);
    if (question === latestQuestion && answer.status === 'known') settle(answer);
  }

  function forget(): void {
    latestQuestion += 1;
    settle({ status: 'known', user: null });
  }

  /** The two listeners live as long as the page, like the answer itself. */
  function start(): void {
    if (hasStarted) return;
    hasStarted = true;
    onOnline(() => {
      if (state.status === 'unknown') void ask();
    });
    onSignedOut(forget);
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

/** The one store of the page. */
export const meStore: MeStore = createMeStore({
  fetchMe: () => fetch(API_PATHS.me, { headers: { Accept: 'application/json' }, cache: 'no-store' }),
  onOnline: watchConnection,
  onSignedOut: watchSignOut,
});
