import { createRequestHandler } from '@react-router/express';
import 'dotenv/config';
import express from 'express';
import compression from 'compression';
import { readFileSync } from 'node:fs';
import { resolve as resolvePath } from 'node:path';
import { createServerLogger } from '@sprqvntrs/logger/server';
import { createHttpLogger } from '@sprqvntrs/logger/http';
import { closePool, getRawDb, poolInitialized } from '#drizzle/db';
import { reportError } from '#app/lib/report-error.server';
import { apiJsonMiddleware } from '#app/lib/api-middleware.server';
import { CONFIG } from '#app/config';
import { startDailyCleaning } from '#app/middleware/daily-cleaning.server';
import { DOOR_PATH } from '#app/lib/ai/model/gate-rpc';
import { endOldJobs } from '#app/models/old-jobs.server';
import { CLIENT_IP_HEADER } from '#app/middleware/rate-limit';
import { canonicalHostRedirect } from '#app/lib/canonical-host';
import { PACKS_PATH } from '#app/lib/packs/manifest';
import { createOAuthRouter } from '#app/lib/mcp/oauth.server';
import { MCP_HTTP_PATH } from '#app/lib/mcp/scopes';
import { createMcpRouter } from '#app/lib/mcp/server.server';
import { dropTrailingSlash, guideOldTabs, isolate, logWithoutQuery } from '#app/lib/shell/request-rules.server';
import { servePacks } from '#app/lib/shell/serve-packs.server';
import { readBuiltShell, serveAssets, serveDoor, serveShell } from '#app/lib/shell/serve-shell.server';
import { doorDocument } from '#app/lib/shell/shell-file';

const { logger, logServerStart, logShutdown, logServerClosed } = createServerLogger({
  serviceName: 'translate-altan-fyi',
  registerGlobalHandlers: true,
  pretty: process.env.NODE_ENV !== 'production',
});

if (process.env.NODE_ENV === 'production' && !process.env.APP_URL) {
  throw new Error('APP_URL is not set');
}

const viteDevServer =
  process.env.NODE_ENV === 'production' ?
    undefined
  : await import('vite').then((vite) =>
      vite.createServer({
        server: { middlewareMode: true },
      }),
    );

// handle SSR requests

const remixHandler = createRequestHandler({
  build:
    viteDevServer ?
      () => viteDevServer.ssrLoadModule('virtual:react-router/server-build')
      // @ts-expect-error this file is generated at build time and relative to build directory
      // eslint-disable-next-line import/no-unresolved
    : await import('#build/server/index.js'),
});

const app = express();
// Trust the reverse proxy (Traefik) so req.protocol/req.hostname/req.ip and the
// URL the @react-router/express adapter builds reflect X-Forwarded-* headers.
// Required in v8: the CSRF check compares the browser Origin against request.url's
// host, so behind a proxy this must be enabled or same-origin actions get aborted.
// Configurable via TRUST_PROXY (default: 1 in production, off in dev). See app/config.
app.set('trust proxy', CONFIG.server.trustProxy);
app.disable('x-powered-by');

// First, because it has to be on every answer, a redirect and a 404 included.
app.use(isolate);

/**
 * THE CLIENT ADDRESS, RESOLVED ONCE AND HANDED ON AS A HEADER.
 *
 * `app/middleware/rate-limit.ts` needs the address a limit counts against, and
 * a React Router middleware only ever sees a `Request`: it has no `req.ip` and
 * no view of `trust proxy`. Reading `x-forwarded-for` there would count a
 * header the client itself can write, so one forged line would open a fresh
 * bucket for every attempt.
 *
 * So Express, which is the only layer that knows the configured hop count,
 * resolves the address and writes it into `x-client-ip`. ANY INCOMING VALUE OF
 * THAT HEADER IS DELETED FIRST, on every request, so the field can only ever
 * carry what this line put there.
 */
app.use((req, _res, next) => {
  delete req.headers[CLIENT_IP_HEADER];
  if (req.ip) req.headers[CLIENT_IP_HEADER] = req.ip;
  next();
});

/**
 * THE CANONICAL HOST, 301, ISSUED BY THE CONTAINER ITSELF.
 *
 * Bay runs no redirect middleware in front of this app. Traefik routes both
 * `kenning.altan.fyi` and the legacy `translate.altan.fyi` here, and the same
 * pair of `stage.` hosts, so the only place a host can be corrected is this
 * line. The rule and the reasoning live in `app/lib/canonical-host.ts`.
 *
 * The host comes from `req.hostname`, which Express resolves through the
 * configured `trust proxy` hop count, so the client-written header is never
 * read directly. That is the same convention as the `x-client-ip` block above.
 */
app.use((req, res, next) => {
  const target = canonicalHostRedirect({ host: req.hostname, path: req.originalUrl });
  if (target === null) {
    next();
    return;
  }
  res.redirect(301, target);
});

// Before compression, the log and the session. See the module for why.
app.use(PACKS_PATH, servePacks({ directory: CONFIG.packs.dir }));

app.use(
  compression({
    filter: (req, res) => {
      if (req.path === MCP_HTTP_PATH || req.path.startsWith(`${MCP_HTTP_PATH}/`)) return false;
      if (String(res.getHeader('Content-Type') ?? '').includes('text/event-stream')) return false;
      return compression.filter(req, res);
    },
  }),
);
app.use(dropTrailingSlash);
app.use(createOAuthRouter());
app.use(createMcpRouter());

if (viteDevServer) {
  app.get(DOOR_PATH, serveDoor(doorDocument('/app/lib/ai/model/gate.worker.ts')));
  app.use(viteDevServer.middlewares);
} else {
  // THE APP. Every app path gets the same bytes, and nothing about the reader is
  // read or written. While developing React Router renders that document.
  app.use(serveShell(readBuiltShell('build')));
  app.use('/assets', serveAssets('build'));
  app.get(DOOR_PATH, serveDoor(readFileSync('build/door.html', 'utf8')));
}
app.use(guideOldTabs);

const httpLogger = createHttpLogger({
  logger,
  excludePaths: ['/healthcheck', '/__manifest'],
  excludeExtensions: ['.ts', '.tsx', '.css', '.js', '.json', '.data', '.ico', '.png', '.svg'],
});

app.use(logWithoutQuery(httpLogger));

// API JSON gate: ensure /api/v1/* responses are always JSON, never HTML
// redirects from session-based auth. Must run before remixHandler.
app.use(apiJsonMiddleware);

// Remix fingerprints its assets so we can cache forever.

// The service worker file and its file list are the two files a browser must
// never serve from its HTTP cache: a stale `sw.js` pins a device on an old
// build, and a stale `precache.json` makes the worker download an old list.
const REVALIDATED_FILES = new Set([resolvePath('build/client/sw.js'), resolvePath('build/client/precache.json')]);

app.use(
  express.static('build/client', {
    maxAge: '1h',
    // A folder is not a page. React Router answers for every address that is not a file.
    index: false,
    redirect: false,
    setHeaders: (res, filePath) => {
      if (REVALIDATED_FILES.has(resolvePath(filePath))) res.setHeader('Cache-Control', 'no-cache');
    },
  }),
);

// The first connection, with its retries. A server that cannot reach its database does not start.
await poolInitialized;

// Before anybody can ask for a page: what the old app still had to send to a model is not sent any more.
await endOldJobs(getRawDb());

// Forgets old sign-up addresses and counters, now and once a day.
startDailyCleaning();

app.all('*', remixHandler);

// The dev server must not be reachable from the network. Set HOST, e.g. HOST=$(tailscale ip -4), to open it to the tailnet on purpose.
function resolveListenHost(env: NodeJS.ProcessEnv): string | undefined {
  if (env.HOST) return env.HOST;
  if (env.NODE_ENV === 'production') return undefined;
  return '127.0.0.1';
}

const port = process.env.PORT || 3000;
const host = resolveListenHost(process.env);
const onListening = (): void => {
  logServerStart(Number(port), { url: `http://${host ?? 'localhost'}:${port}` });
};
const server = host ? app.listen(Number(port), host, onListening) : app.listen(port, onListening);

// Graceful shutdown
// Timeline: SIGTERM → app cleanup (0-8s) → force exit (8s) → Docker SIGKILL (10s)
const FORCE_EXIT_TIMEOUT_MS = 8_000;
const CONNECTION_DRAIN_TIMEOUT_MS = 5_000;
let isShuttingDown = false;

async function gracefulShutdown(signal: string) {
  if (isShuttingDown) {
    logger.warn('Shutdown already in progress, ignoring duplicate signal', { signal });
    return;
  }
  isShuttingDown = true;
  logShutdown(signal);

  // Force exit safety net — fires before Docker's SIGKILL
  const forceExitTimer = setTimeout(() => {
    logger.error('Shutdown timed out, forcing exit');
    process.exit(1);
  }, FORCE_EXIT_TIMEOUT_MS);
  forceExitTimer.unref();

  try {
    // 1. Stop accepting new connections and drain idle keep-alive connections
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
    server.closeIdleConnections();

    // Force-close remaining connections after grace period
    const drainTimer = setTimeout(() => {
      logger.warn('Forcing remaining connections closed');
      server.closeAllConnections();
    }, CONNECTION_DRAIN_TIMEOUT_MS);
    drainTimer.unref();

    // 2. Close Vite dev server in development
    if (viteDevServer) {
      await viteDevServer.close();
    }

    // 3. Close database pool (also clears stats interval)
    await closePool();

    clearTimeout(drainTimer);
    logServerClosed();
    process.exit(0);
  } catch (err) {
    logger.error('Error during shutdown', { error: err instanceof Error ? err : String(err) });
    reportError(err, { source: 'server-shutdown' });
    process.exit(1);
  }
}

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));

// Mirror createServerLogger's global handlers (registerGlobalHandlers: true) into
// the reportError seam so consumer telemetry (Sentry/Datadog/etc.) sees these
// process-level errors. The logger's own pino handlers stay in place.
process.on('uncaughtException', (error) => {
  reportError(error, { source: 'server-uncaught' });
});
process.on('unhandledRejection', (reason) => {
  reportError(reason, { source: 'server-unhandled-rejection' });
});
