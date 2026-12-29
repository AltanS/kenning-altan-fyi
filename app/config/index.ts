/**
 * Centralized Application Configuration
 *
 * Single source of truth for all environment variable access.
 *
 * Benefits:
 * - Type-safe configuration access throughout the application
 * - Single place to see all environment variable requirements
 * - Runtime validation with clear error messages
 * - Easy to mock for testing
 * - Clear separation of concerns: environment config vs domain config vs constants
 *
 * Usage:
 * ```typescript
 * import { CONFIG } from '#app/config';
 *
 * const port = CONFIG.server.port;
 * const isProduction = CONFIG.app.isProduction;
 * ```
 */

import { requireEnv, optionalEnv, optionalBoolEnv, optionalIntEnv } from '@sprqvntrs/helpers';

import type { SignUpMode } from '#app/lib/shell/contract';

/**
 * Parses the `TRUST_PROXY` env var into a value suitable for Express's
 * `app.set('trust proxy', <value>)`. Deliberately polymorphic (matches
 * Express's own accepted argument shapes), so this does NOT use the
 * single-type `optional*Env` helpers above.
 *
 * - unset/empty -> `1` hop in production (single Traefik hop), `false` otherwise
 *   (dev/test has no proxy in front of it and must not trust spoofable
 *   X-Forwarded-* headers)
 * - 'true' / 'false' (case-insensitive) -> boolean
 * - integer string (e.g. '1', '2') -> number of hops to trust
 * - anything else -> trimmed string as-is (Express presets/CIDRs, e.g.
 *   'loopback', '10.0.0.0/8', 'uniquelocal', or a comma-separated list)
 */
function parseTrustProxy(raw: string | undefined, isProduction: boolean): boolean | number | string {
  if (raw === undefined || raw.trim() === '') return isProduction ? 1 : false;
  const value = raw.trim();
  const lower = value.toLowerCase();
  if (lower === 'true') return true;
  if (lower === 'false') return false;
  if (/^\d+$/.test(value)) return Number(value);
  return value;
}

export const CONFIG = {
  /**
   * Application Environment
   */
  app: {
    isProduction: process.env.NODE_ENV === 'production',
    url: optionalEnv('APP_URL', 'http://localhost:3000'),
  },

  /**
   * Server Configuration
   */
  server: {
    port: optionalIntEnv('PORT', 3000),
    /**
     * Express `trust proxy` setting. Required behind a reverse proxy (Traefik)
     * so `request.url`'s host/proto reflect X-Forwarded-* headers — React
     * Router v8's CSRF check compares the browser's Origin against that host,
     * so without this, same-origin POST actions get aborted in production.
     * Configurable via TRUST_PROXY (see parseTrustProxy above for accepted formats).
     */
    trustProxy: parseTrustProxy(process.env.TRUST_PROXY, process.env.NODE_ENV === 'production'),
  },

  /**
   * Database Configuration
   */
  database: {
    host: optionalEnv('DB_HOST', 'localhost'),
    port: optionalIntEnv('DB_PORT', 5432),
    user: optionalEnv('DB_USER', 'postgres'),
    password: optionalEnv('DB_PASSWORD', 'postgres'),
    name: optionalEnv('DB_NAME', 'translate_altan_fyi'),
    ssl: optionalBoolEnv('DB_SSL', false),
    get url() {
      return `postgres://${this.user}:${this.password}@${this.host}:${this.port}/${this.name}`;
    },
    pool: {
      max: optionalIntEnv('DB_POOL_MAX', 10),
      min: optionalIntEnv('DB_POOL_MIN', 2),
      idleTimeoutMillis: optionalIntEnv('DB_IDLE_TIMEOUT_MS', 30000),
      connectionTimeoutMillis: optionalIntEnv('DB_CONNECTION_TIMEOUT_MS', 5000),
    },
  },

  /**
   * Session Configuration
   */
  session: {
    get secret() {
      return CONFIG.app.isProduction ? requireEnv('SESSION_SECRET') : 's3cr3t';
    },
  },

  /**
   * Who may make an account
   *
   * ONLY THE EXACT WORD `open` OPENS IT. A missing, empty or misspelled SIGN_UP
   * means `invite`, so a forgotten setting cannot let the bots back in. In
   * `invite` the page says that sign-up is closed, and `pnpm cli invite` prints
   * a link. Read when it is asked for, so a test can turn it.
   */
  signUp: {
    get mode(): SignUpMode {
      return process.env.SIGN_UP === 'open' ? 'open' : 'invite';
    },
  },

  /**
   * Transactional mail (M191)
   *
   * Three mails exist: the sign-up link, its answer for an address that already
   * has an account, and the password reset. Their links start with `APP_URL`,
   * never with the host of a request, which the caller chooses. The transport is
   * a plain `fetch` to pigeon's REST endpoint; without a key and a base URL,
   * development logs the mail to the console instead of sending it.
   */
  email: {
    // `kenning.altan.fyi` must be registered and verified as a sending domain
    // in pigeon before this address can actually send mail, or pigeon answers
    // 502 for an unregistered domain.
    from: optionalEnv('EMAIL_FROM', 'no-reply@kenning.altan.fyi'),
    pigeonApiKey: optionalEnv('PIGEON_API_KEY', ''),
    pigeonBaseUrl: optionalEnv('PIGEON_BASE_URL', ''),
  },

  /**
   * The build stamp
   *
   * `KENNING_BUILD_SHA` is the escape hatch, not the normal path. The BUILD
   * stage of `Dockerfile.pnpm` installs git and `.dockerignore` keeps `.git`
   * in the context, so `git rev-parse` answers during the image build and the
   * stamp lands in the bundles and in `build/build-info.json` without anybody
   * passing anything. This variable is what a build with no repository uses
   * instead. Empty means unset: `app/lib/build-info.server.ts` falls back to
   * git, and then to the literal `unknown`. `vite.config.ts` reads the same
   * variable, and it must, or a build would stamp the bundles from the
   * override and the server from git.
   */
  build: {
    shaOverride: optionalEnv('KENNING_BUILD_SHA', ''),
  },

  /**
   * Downloadable packs
   *
   * The folder that is served as `/packs/`: engines, word lists and courses,
   * with `manifest.json` beside them. In production it is a volume, never a part
   * of the image. `/api/ready` compares the two.
   */
  packs: {
    dir: optionalEnv('PACKS_DIR', 'packs'),
  },

  /**
   * Hosted Cloud MCP server (`/mcp`, `/mcp/public`, `/oauth/*`, `/.well-known/*`).
   *
   * Off by default until `MCP_ENABLED=true` is set, so any installation can
   * disable remote agent access cleanly without touching sync or the web app.
   * Read on demand so unit and integration tests can flip it in-process.
   */
  mcp: {
    get enabled(): boolean {
      return optionalBoolEnv('MCP_ENABLED', false);
    },
  },
} as const;

export type Config = typeof CONFIG;

/**
 * Throws when a value that the running server needs is missing.
 *
 * WHY IT EXISTS. `CONFIG` reads the session secret only when it is used, so that
 * `pnpm build` can load the server bundle with an empty environment. The price
 * would be a server that starts without its secret and fails later, one reader
 * at a time. This is the check that keeps that failure at the start, where the
 * deploy sees it. `drizzle/db.ts` calls it before the first connection.
 */
export function assertStartConfig(): void {
  // The getter throws in production when `SESSION_SECRET` is not set.
  if (CONFIG.session.secret === '') throw new Error('SESSION_SECRET is empty');
}
