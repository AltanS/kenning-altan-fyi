/**
 * Sign-in at OpenRouter with PKCE (openrouter.ai/docs/use-cases/oauth-pkce). The page makes the verifier, leaves
 * for openrouter.ai, comes back to `SIGN_IN_PATH` with a code, and hands code and verifier to the gate, which
 * changes them for the key (`exchangeCode`). The key never passes the page.
 */
import { z } from 'zod';

export const SIGN_IN_PATH = '/settings/connect';

const AUTH = 'https://openrouter.ai/auth';
const EXCHANGE = 'https://openrouter.ai/api/v1/auth/keys';
const STORED = 'kenning.sign-in';

const pendingSchema = z.object({
  verifier: z.string(),
  state: z.string(),
  /** Whose gate gets the code. */
  connectionId: z.string(),
  /** The path of this app to come back to. */
  back: z.string(),
  stay: z.boolean(),
  /** What the screen had typed, as the screen writes it. */
  draft: z.string().nullable(),
});
type Pending = z.infer<typeof pendingSchema>;

/** A path of this app, never another site. */
function ownPath(path: string): string {
  return /^\/(?![/\\])/u.test(path) ? path : '/';
}

function base64Url(bytes: Uint8Array): string {
  return btoa(String.fromCodePoint(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}

function randomText(): string {
  return base64Url(crypto.getRandomValues(new Uint8Array(32)));
}

export interface SignInStart {
  connectionId: string;
  origin: string;
  /** "Stay connected on this device". */
  stay: boolean;
  back: string;
  draft?: string | null;
  storage?: Storage;
}

/** The address to send the learner to. The verifier stays in this tab until the exchange. */
export async function startSignIn({ connectionId, origin, stay, back, draft = null, storage = sessionStorage }: SignInStart): Promise<string> {
  const pending: Pending = { verifier: randomText(), state: randomText(), connectionId, back: ownPath(back), stay, draft };
  storage.setItem(STORED, JSON.stringify(pending));
  const challenge = base64Url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(pending.verifier))));
  const address = new URL(AUTH);
  address.search = new URLSearchParams({
    callback_url: `${origin}${SIGN_IN_PATH}`,
    code_challenge: challenge,
    code_challenge_method: 'S256',
    state: pending.state,
    limit: '5',
    expiration: '30-days',
    key_label: 'language-learning',
  }).toString();
  return address.href;
}

function takePending(storage: Storage): Pending | null {
  const stored = storage.getItem(STORED);
  storage.removeItem(STORED);
  try {
    return pendingSchema.safeParse(JSON.parse(stored ?? 'null')).data ?? null;
  } catch {
    return null;
  }
}

export interface SignInReturn {
  /** For `Connections.finishSignIn`. null: there is no code, or the answer is not to the question of this tab. */
  answer: { connectionId: string; code: string; verifier: string } | null;
  back: string;
  stay: boolean;
  draft: string | null;
}

export interface ReturnAddress {
  address: string;
  /** Writes another path into the address bar. */
  replace: (path: string) => void;
  storage?: Storage;
}

/**
 * Takes the code out of the address before it reads anything else. `back`, `stay` and `draft` come back also when
 * the learner said no at OpenRouter.
 */
export function readSignIn({ address, replace, storage = sessionStorage }: ReturnAddress): SignInReturn {
  const { pathname, searchParams } = new URL(address);
  replace(pathname);
  const code = searchParams.get('code');
  const pending = takePending(storage);
  if (pending === null) return { answer: null, back: '/', stay: false, draft: null };
  const { verifier, state, connectionId, back, stay, draft } = pending;
  const isOurs = code !== null && searchParams.get('state') === state;
  return { answer: isOurs ? { connectionId, code, verifier } : null, back: ownPath(back), stay, draft };
}

/**
 * The return of this page. Once per page: StrictMode runs effects twice, and a code works one time only. `take` runs
 * at the start of the page, before the router or anything else reads the address.
 */
export function createSignInReturn() {
  let returned: SignInReturn | null = null;
  let isFinished = false;

  return {
    take(from: ReturnAddress): void {
      if (returned !== null || new URL(from.address).pathname !== SIGN_IN_PATH) return;
      returned = readSignIn(from);
    },
    /** null when this page did not start on the address of the return. */
    read: (): SignInReturn | null => returned,
    /** Hands the code to the gate, the first time only. */
    finish(hand: (answer: NonNullable<SignInReturn['answer']>, opts: { stay: boolean }) => void): void {
      if (isFinished || returned === null || returned.answer === null) return;
      isFinished = true;
      hand(returned.answer, { stay: returned.stay });
    },
  };
}

export const signInReturn = createSignInReturn();

const exchangeSchema = z.object({ key: z.string().min(1) });

/** In the gate: the key for a code, or null. A reason of the provider is not passed on, its text could quote the code. */
export async function exchangeCode(send: typeof fetch, { code, verifier }: { code: string; verifier: string }): Promise<string | null> {
  try {
    const response = await send(EXCHANGE, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code, code_verifier: verifier, code_challenge_method: 'S256' }),
    });
    return response.ok ? exchangeSchema.parse(await response.json()).key : null;
  } catch {
    return null;
  }
}
