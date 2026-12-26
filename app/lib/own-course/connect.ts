/**
 * Sign-in at OpenRouter with PKCE (openrouter.ai/docs/use-cases/oauth-pkce). The page makes the verifier, leaves
 * for openrouter.ai, comes back to `CONNECT_PATH` with a code, and hands code and verifier to the maker, which
 * gets the key. The key never passes the page.
 */
import { z } from 'zod';

export const CONNECT_PATH = '/settings/connect';

const AUTH = 'https://openrouter.ai/auth';
const STORED = 'kenning.connect';

const pendingSchema = z.object({
  verifier: z.string(),
  state: z.string(),
  /** The path of this app to come back to. */
  back: z.string(),
  stay: z.boolean(),
  /** What the screen had typed, as the screen writes it. */
  draft: z.string().nullable(),
});

/** A path of this app, never another site. */
function ownPath(path: string): string {
  return /^\/(?![/\\])/u.test(path) ? path : '/';
}
type Pending = z.infer<typeof pendingSchema>;

function randomText(): string {
  return base64Url(crypto.getRandomValues(new Uint8Array(32)));
}

function base64Url(bytes: Uint8Array): string {
  return btoa(String.fromCodePoint(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}

export interface ConnectStart {
  origin: string;
  /** "Stay connected on this device". */
  stay: boolean;
  back: string;
  draft?: string | null;
  storage?: Storage;
}

/** The address to send the reader to. The verifier stays in this tab until the exchange. */
export async function startConnect({ origin, stay, back, draft = null, storage = sessionStorage }: ConnectStart): Promise<string> {
  const pending: Pending = { verifier: randomText(), state: randomText(), back: ownPath(back), stay, draft };
  storage.setItem(STORED, JSON.stringify(pending));
  const challenge = base64Url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(pending.verifier))));
  const address = new URL(AUTH);
  address.search = new URLSearchParams({
    callback_url: `${origin}${CONNECT_PATH}`,
    code_challenge: challenge,
    code_challenge_method: 'S256',
    state: pending.state,
    limit: '5',
    expiration: '30-days',
    key_label: 'language-courses',
  }).toString();
  return address.href;
}

function takePending(storage: Storage): Partial<Pending> {
  const stored = storage.getItem(STORED);
  storage.removeItem(STORED);
  try {
    const read = pendingSchema.safeParse(JSON.parse(stored ?? 'null'));
    return read.success ? read.data : {};
  } catch {
    return {};
  }
}

export interface Connected {
  /** For the command "connect". null when there is no code, or the answer is not to the question of this tab. */
  answer: { code: string; verifier: string } | null;
  back: string;
  stay: boolean;
  draft: string | null;
}

/**
 * Call once on `CONNECT_PATH`, before anything else reads the address: it takes the code out of it at once.
 * `back`, `stay` and `draft` come back also when the reader said no at OpenRouter.
 */
export function finishConnect({
  address,
  replace,
  storage = sessionStorage,
}: {
  address: string;
  replace: (path: string) => void;
  storage?: Storage;
}): Connected {
  const { pathname, searchParams } = new URL(address);
  replace(pathname);
  const code = searchParams.get('code');
  const { verifier, state, back = '/', stay = false, draft = null } = takePending(storage);
  const isOurs = code !== null && verifier !== undefined && searchParams.get('state') === state;
  return { answer: isOurs ? { code, verifier } : null, back: ownPath(back), stay, draft };
}
