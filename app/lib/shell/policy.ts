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
 * REPORT ONLY in this slice: the browser says what it would block and blocks
 * nothing. The name of the header is the only thing that changes later.
 */

export const POLICY_HEADER = 'Content-Security-Policy-Report-Only';

/** Our own Matomo. `app/components/site/matomo.tsx` loads its script and posts to it. */
const ANALYTICS_ORIGIN = 'https://matomo.sprqvntrs.com';

interface PolicyParts {
  /** What may run besides our own files: hashes or a nonce, each in its quotes. */
  inlineScripts: readonly string[];
  isAnalyticsEnabled: boolean;
}

function writePolicy({ inlineScripts, isAnalyticsEnabled }: PolicyParts): string {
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
    'manifest-src': ["'self'"],
    'object-src': ["'none'"],
    'base-uri': ["'none'"],
    'form-action': ["'self'"],
    'frame-ancestors': ["'none'"],
  };
  return Object.entries(directives)
    .map(([name, sources]) => [name, ...sources].join(' '))
    .join('; ');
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
export function documentPolicy({ nonce, isAnalyticsEnabled }: { nonce: string; isAnalyticsEnabled: boolean }): string {
  return writePolicy({ inlineScripts: [`'nonce-${nonce}'`], isAnalyticsEnabled });
}
