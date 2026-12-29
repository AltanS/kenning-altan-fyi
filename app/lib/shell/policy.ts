/**
 * The Content-Security-Policy of the two kinds of document.
 *
 * THE SHELL is one static file, the same bytes for everybody, so it cannot carry
 * a nonce. Its inline scripts are allowed by their hashes, which the build step
 * writes to `build/shell.json`.
 *
 * A SERVER PAGE is written per request, so it gets a fresh nonce.
 *
 * ANALYTICS EXISTS IN SERVER PAGES ONLY. The shell never loads the tracker, so
 * its policy does not name the tracker's host, and a screen that holds typed
 * text could not send it there by mistake.
 *
 * A WORKER HAS A POLICY OF ITS OWN. The page's policy ends at the worker, and a
 * worker that came without the header may do anything. The engines run there, on
 * the reader's text. So every script under `/assets` carries one, and a script
 * that is no worker ignores it. A worker that an engine makes from a blob takes
 * the policy of the worker that made it.
 */
import { MAKER_POLICY } from '#app/lib/ai/model/gate-rpc';

export const POLICY_HEADER = 'Content-Security-Policy';

/** Our own Matomo. `app/components/site/matomo.tsx` loads its script and posts to it. */
const ANALYTICS_ORIGIN = 'https://matomo.sprqvntrs.com';

/** Internal header used by `/oauth/authorize` to allow a single validated redirect origin in `form-action`. Removed before sending. */
export const EXTRA_FORM_ACTION_HEADER = 'X-Kenning-Form-Action-Origin';

interface PolicyParts {
  /** What may run besides our own files: hashes or a nonce, each in its quotes. */
  inlineScripts: readonly string[];
  isAnalyticsEnabled: boolean;
  /** Additional origins allowed in `form-action` (only for validated OAuth 2.1 consent redirects). */
  extraFormActions?: readonly string[];
}

function writePolicy({ inlineScripts, isAnalyticsEnabled, extraFormActions = [] }: PolicyParts): string {
  const analytics = isAnalyticsEnabled ? [ANALYTICS_ORIGIN] : [];
  const directives = {
    'default-src': ["'self'"],
    // WebAssembly compiles under its own keyword. No engine needs `unsafe-eval`.
    'script-src': ["'self'", "'wasm-unsafe-eval'", ...inlineScripts, ...analytics],
    // React and Radix write style attributes.
    'style-src': ["'self'", "'unsafe-inline'"],
    'img-src': ["'self'", 'data:', 'blob:', ...analytics],
    'font-src': ["'self'"],
    'connect-src': ["'self'", ...analytics],
    'media-src': ["'self'", 'blob:'],
    'worker-src': ["'self'", 'blob:'],
    // The door to a model in the home network (app/lib/ai/model/door.ts).
    'frame-src': ["'self'"],
    'manifest-src': ["'self'"],
    'object-src': ["'none'"],
    'base-uri': ["'none'"],
    'form-action': ["'self'", ...extraFormActions],
    'frame-ancestors': ["'none'"],
  };
  return Object.entries(directives)
    .map(([name, sources]) => [name, ...sources].join(' '))
    .join('; ');
}

/**
 * The policy of a worker of ours: our own files, WebAssembly, and the threads
 * that an engine starts from a blob.
 */
export const WORKER_POLICY = [
  "default-src 'none'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "connect-src 'self'",
  "worker-src 'self' blob:",
].join('; ');

/** The name of the built file of app/lib/own-course/worker/own-course-maker.worker.ts. */
const MAKER_FILE = /(?:^|[/\\])own-course-maker\.worker-[\w-]+\.js$/;

/**
 * A gate file that is asked for without a target, as the service worker does when it keeps the file. Nobody starts
 * it like that, and a worker that came without any policy could reach everything.
 */
export const CLOSED_POLICY = "default-src 'none'";

/** The policy of one built file under `/assets`. The course maker reaches no network at all. A gate is not among them: gate-rpc.ts writes its policy. */
export function assetPolicy(path: string): string {
  return MAKER_FILE.test(path) ? MAKER_POLICY : WORKER_POLICY;
}

/**
 * The policy of the shell document.
 *
 * @param scriptHashes `'sha256-...'` of every inline script of the built file, quotes included.
 */
export function shellPolicy(scriptHashes: readonly string[]): string {
  return writePolicy({ inlineScripts: scriptHashes, isAnalyticsEnabled: false });
}

/** The policy of one server page. */
export function documentPolicy({
  nonce,
  isAnalyticsEnabled,
  extraFormActions,
}: {
  nonce: string;
  isAnalyticsEnabled: boolean;
  extraFormActions?: readonly string[];
}): string {
  return writePolicy({ inlineScripts: [`'nonce-${nonce}'`], isAnalyticsEnabled, extraFormActions });
}
