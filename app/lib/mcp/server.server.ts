/**
 * Stateless Streamable HTTP MCP server and Express router for Kenning.
 *
 * Serves two endpoints:
 * - `POST /mcp` (authenticated via Bearer PAT or OAuth 2.1 access token, RFC 9728 challenges)
 * - `POST /mcp/public` (anonymous read-only curriculum and dictionary tools)
 *
 * Each POST request constructs a fresh stateless `StreamableHTTPServerTransport`
 * and `McpServer` instance, tearing both down when the HTTP response closes.
 */
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import express, { type NextFunction, type Request, type RequestHandler, type Response, type Router } from 'express';

import { CONFIG } from '#app/config';
import { SERVER_BUILD } from '#app/lib/build-info.server';
import { createComponentLogger } from '#app/lib/logger';
import { bearerChallengeHeader } from '#app/lib/mcp/oauth.server';
import { getServerPacks, type ServerPackRegistry } from '#app/lib/mcp/packs.server';
import { MCP_HTTP_PATH, MCP_PUBLIC_HTTP_PATH, mcpResourceUrl } from '#app/lib/mcp/scopes';
import { resolveBearerToken, type ResolvedBearerToken } from '#app/lib/mcp/tokens.server';
import { registerKenningCapabilities, type McpContext } from '#app/lib/mcp/tools.server';
import { networkOf } from '#app/middleware/client-network';
import { CLIENT_IP_HEADER, spendRequest } from '#app/middleware/rate-limit';
import type { Database } from '#drizzle/database';
import { getRawDb } from '#drizzle/db';

const log = createComponentLogger('McpServer');

const MINUTE_MS = 60 * 1000;
const AUTHED_RATE_LIMIT = { limit: 120, windowMs: MINUTE_MS } as const;
const PUBLIC_RATE_LIMIT = { limit: 60, windowMs: MINUTE_MS } as const;
const MAX_JSON_BODY_BYTES = 256 * 1024;

const CORS_ALLOW_ORIGIN = '*';
const CORS_ALLOW_METHODS = 'GET, POST, DELETE, OPTIONS';
const CORS_ALLOW_HEADERS =
  'Authorization, Content-Type, Accept, MCP-Protocol-Version, Mcp-Session-Id';
const CORS_EXPOSE_HEADERS = 'Mcp-Session-Id';

const MCP_ROUTER_PATHS = [MCP_HTTP_PATH, MCP_PUBLIC_HTTP_PATH];

const parsedBuildTime = Date.parse(SERVER_BUILD.builtAt);
const DEFAULT_BUILD_TIME = Number.isFinite(parsedBuildTime) ? parsedBuildTime : Date.now();

export interface McpRouterDeps {
  getDb?: () => Database | null;
  packs?: ServerPackRegistry;
  appUrl?: () => string;
  isEnabled?: () => boolean;
  now?: () => number;
  buildTime?: number;
  resolveToken?: (input: {
    rawToken: string;
    expectedResource: string;
    now: Date;
  }) => Promise<ResolvedBearerToken | null>;
  loadSnapshot?: McpContext['loadSnapshot'];
  appendReviews?: McpContext['appendReviews'];
  upsertRow?: McpContext['upsertRow'];
  listPublicCourses?: McpContext['listPublicCourses'];
  getPublicCourse?: McpContext['getPublicCourse'];
  audit?: McpContext['audit'];
}

/** Creates a request-scoped Kenning `McpServer` bound to `ctx`. */
export function createKenningMcpServer(ctx: McpContext): McpServer {
  const server = new McpServer({
    name: 'kenning',
    version: SERVER_BUILD.version,
  });
  registerKenningCapabilities(server, ctx);
  return server;
}

/**
 * Creates the Express router handling `/mcp` (authenticated) and `/mcp/public` (public read-only).
 * Scoped strictly to those two paths so other web routes are never intercepted.
 */
export function createMcpRouter(deps?: McpRouterDeps): Router {
  const router = express.Router();
  const getDb = deps?.getDb ?? (() => getRawDb());
  const getPacks = (): ServerPackRegistry => deps?.packs ?? getServerPacks();
  const getAppUrl = deps?.appUrl ?? (() => CONFIG.app.url);
  const isEnabled = deps?.isEnabled ?? (() => CONFIG.mcp.enabled);
  const now = deps?.now ?? Date.now;
  const buildTime = deps?.buildTime ?? DEFAULT_BUILD_TIME;

  const resolveToken =
    deps?.resolveToken ??
    (async (input: { rawToken: string; expectedResource: string; now: Date }) => {
      const db = getDb();
      if (db === null) return null;
      return resolveBearerToken(db, input);
    });

  const parseJson = express.json({ limit: MAX_JSON_BODY_BYTES });

  router.all(MCP_ROUTER_PATHS, (req, res, next) => {
    if (!isEnabled()) {
      res.status(404).json({ error: 'not_found' });
      return;
    }
    setMcpCorsHeaders(res);
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  const methodNotAllowed: RequestHandler = (_req, res) => {
    res.setHeader('Allow', 'POST, OPTIONS');
    res.status(405).json(jsonRpcError(-32000, 'Method not allowed. Use POST for stateless MCP requests.'));
  };

  router.get(MCP_HTTP_PATH, methodNotAllowed);
  router.delete(MCP_HTTP_PATH, methodNotAllowed);
  router.get(MCP_PUBLIC_HTTP_PATH, methodNotAllowed);
  router.delete(MCP_PUBLIC_HTTP_PATH, methodNotAllowed);

  router.post(
    MCP_HTTP_PATH,
    parseJson,
    wrapAsync(async (req, res) => {
      res.setHeader('Cache-Control', 'no-store');
      const appUrl = getAppUrl();
      const rawToken = extractBearerToken(req);

      if (rawToken === null) {
        res.setHeader('WWW-Authenticate', bearerChallengeHeader({ appUrl }));
        res.status(401).json(jsonRpcError(-32001, 'Missing Authorization Bearer token'));
        return;
      }

      const auth = await resolveToken({
        rawToken,
        expectedResource: mcpResourceUrl(appUrl),
        now: new Date(now()),
      });

      if (auth === null) {
        res.setHeader(
          'WWW-Authenticate',
          bearerChallengeHeader({
            appUrl,
            error: 'invalid_token',
            description: 'Bearer token is invalid, expired, revoked, or targets another resource',
          }),
        );
        res.status(401).json(jsonRpcError(-32001, 'Invalid or expired Bearer token'));
        return;
      }

      const retryAfter = spendRequest({
        key: `mcp:token:${auth.tokenId}`,
        limit: AUTHED_RATE_LIMIT.limit,
        windowMs: AUTHED_RATE_LIMIT.windowMs,
      });
      if (retryAfter !== null) {
        res.setHeader('Retry-After', String(retryAfter));
        res.status(429).json(jsonRpcError(-32000, 'Rate limit exceeded for this MCP token'));
        return;
      }

      const ctx: McpContext = {
        mode: 'authenticated',
        auth,
        packs: getPacks(),
        db: getDb(),
        now,
        buildTime,
        loadSnapshot: deps?.loadSnapshot,
        appendReviews: deps?.appendReviews,
        upsertRow: deps?.upsertRow,
        listPublicCourses: deps?.listPublicCourses,
        getPublicCourse: deps?.getPublicCourse,
        audit: deps?.audit,
      };

      await handleStatelessMcpPost(req, res, ctx);
    }),
  );

  router.post(
    MCP_PUBLIC_HTTP_PATH,
    parseJson,
    wrapAsync(async (req, res) => {
      res.setHeader('Cache-Control', 'no-store');
      const retryAfter = spendRequest({
        key: `mcp:public:${expressClientNetwork(req)}`,
        limit: PUBLIC_RATE_LIMIT.limit,
        windowMs: PUBLIC_RATE_LIMIT.windowMs,
      });
      if (retryAfter !== null) {
        res.setHeader('Retry-After', String(retryAfter));
        res.status(429).json(jsonRpcError(-32000, 'Rate limit exceeded for public MCP requests'));
        return;
      }

      const ctx: McpContext = {
        mode: 'public',
        auth: null,
        packs: getPacks(),
        db: getDb(),
        now,
        buildTime,
        listPublicCourses: deps?.listPublicCourses,
        getPublicCourse: deps?.getPublicCourse,
      };

      await handleStatelessMcpPost(req, res, ctx);
    }),
  );

  // Scoped JSON-RPC error handler for malformed or oversized POST bodies on MCP routes.
  router.use((err: Error, req: Request, res: Response, next: NextFunction) => {
    if (req.path !== MCP_HTTP_PATH && req.path !== MCP_PUBLIC_HTTP_PATH) {
      next(err);
      return;
    }
    setMcpCorsHeaders(res);
    res.setHeader('Cache-Control', 'no-store');
    if (err instanceof SyntaxError) {
      res.status(400).json(jsonRpcError(-32700, 'Parse error: malformed JSON body'));
      return;
    }
    if ('type' in err && err.type === 'entity.too.large') {
      res.status(413).json(jsonRpcError(-32000, 'Request body exceeds 256 KB limit'));
      return;
    }
    log.error('MCP router error', { path: req.path, reason: err.message });
    res.status(500).json(jsonRpcError(-32603, 'Internal server error'));
  });

  return router;
}

async function handleStatelessMcpPost(req: Request, res: Response, ctx: McpContext): Promise<void> {
  const server = createKenningMcpServer(ctx);
  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });

  res.on('close', () => {
    void transport.close();
    void server.close();
  });

  await server.connect(transport);
  await transport.handleRequest(req, res, req.body);
}

function setMcpCorsHeaders(res: Response): void {
  res.setHeader('Access-Control-Allow-Origin', CORS_ALLOW_ORIGIN);
  res.setHeader('Access-Control-Allow-Methods', CORS_ALLOW_METHODS);
  res.setHeader('Access-Control-Allow-Headers', CORS_ALLOW_HEADERS);
  res.setHeader('Access-Control-Expose-Headers', CORS_EXPOSE_HEADERS);
}

function extractBearerToken(req: Request): string | null {
  const raw = req.headers.authorization;
  if (raw === undefined) return null;
  const header = Array.isArray(raw) ? raw[0] : raw;
  if (header === undefined) return null;
  const match = /^Bearer\s+(\S+)$/i.exec(header.trim());
  return match?.[1] ?? null;
}

function expressClientNetwork(req: Request): string {
  const header = req.headers[CLIENT_IP_HEADER];
  const address = Array.isArray(header) ? header[0] : header;
  if (address !== undefined && address !== '') return networkOf(address);
  if (req.ip !== undefined && req.ip !== '') return networkOf(req.ip);
  return 'unknown';
}

function jsonRpcError(code: number, message: string) {
  return {
    jsonrpc: '2.0' as const,
    error: { code, message },
    id: null,
  };
}

function wrapAsync(handler: (req: Request, res: Response) => Promise<void>): RequestHandler {
  return (req, res) => {
    void runAsyncHandler(handler, req, res);
  };
}

async function runAsyncHandler(
  handler: (req: Request, res: Response) => Promise<void>,
  req: Request,
  res: Response,
): Promise<void> {
  try {
    await handler(req, res);
  } catch (cause) {
    if (res.headersSent) return;
    setMcpCorsHeaders(res);
    res.setHeader('Cache-Control', 'no-store');
    log.error('MCP request handler failed', {
      path: req.path,
      reason: cause instanceof Error ? cause.message : String(cause),
    });
    res.status(500).json(jsonRpcError(-32603, 'Internal server error'));
  }
}
