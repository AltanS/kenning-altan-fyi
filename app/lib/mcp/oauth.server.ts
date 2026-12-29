/**
 * OAuth 2.1 authorization server metadata, CIMD + DCR client resolution,
 * PKCE S256 authorization code and rotating refresh token flows, token revocation,
 * and the Express router serving `/.well-known/*` and `/oauth/*`.
 */
import { randomUUID } from 'node:crypto';
import dns from 'node:dns/promises';

import { and, eq, gt, isNotNull, isNull } from 'drizzle-orm';
import express, { type NextFunction, type Request, type RequestHandler, type Response, type Router } from 'express';
import { z } from 'zod';

import { CONFIG } from '#app/config';
import { createComponentLogger } from '#app/lib/logger';
import {
  MCP_SCOPES,
  MCP_TOKEN_PREFIXES,
  OAUTH_AUTHORIZE_PATH,
  OAUTH_REGISTER_PATH,
  OAUTH_REVOKE_PATH,
  OAUTH_TOKEN_PATH,
  WELL_KNOWN_AUTH_SERVER_PATH,
  WELL_KNOWN_PROTECTED_RESOURCE_MCP_PATH,
  WELL_KNOWN_PROTECTED_RESOURCE_PATH,
  canonicalOrigin,
  isAllowedRedirectUri,
  isCimdClientId,
  isPrivateOrReservedIp,
  matchesResource,
  mcpResourceUrl,
  parseScopes,
  sha256Hex,
  verifyPkceS256,
  type McpScope,
} from '#app/lib/mcp/scopes';
import { generateMcpToken, revokeOAuthFamily } from '#app/lib/mcp/tokens.server';
import { networkOf } from '#app/middleware/client-network';
import { CLIENT_IP_HEADER, spendRequest } from '#app/middleware/rate-limit';
import type { Database } from '#drizzle/database';
import { getRawDb } from '#drizzle/db';
import { mcpTokens, oauthClients, oauthCodes, oauthRefreshTokens, users } from '#drizzle/schema';

const log = createComponentLogger('McpOAuth');

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

const CIMD_CACHE_TTL_MS = 10 * MINUTE_MS;
const CIMD_CACHE_MAX_ENTRIES = 256;
const CIMD_FETCH_TIMEOUT_MS = 2500;
const CIMD_MAX_BODY_BYTES = 32 * 1024;

const AUTH_CODE_TTL_MS = 5 * MINUTE_MS;
const ACCESS_TOKEN_TTL_SECONDS = 3600;
const REFRESH_TOKEN_TTL_DAYS = 30;

const REGISTER_RATE_LIMIT = { limit: 10, windowMs: HOUR_MS } as const;
const TOKEN_RATE_LIMIT = { limit: 60, windowMs: MINUTE_MS } as const;
const REVOKE_RATE_LIMIT = { limit: 30, windowMs: MINUTE_MS } as const;

const CORS_ALLOW_ORIGIN = '*';
const CORS_ALLOW_METHODS = 'GET, POST, OPTIONS';
const CORS_ALLOW_HEADERS = 'Authorization, Content-Type, MCP-Protocol-Version, Mcp-Session-Id';

const OAUTH_ROUTER_PATHS = [
  WELL_KNOWN_PROTECTED_RESOURCE_PATH,
  WELL_KNOWN_PROTECTED_RESOURCE_MCP_PATH,
  WELL_KNOWN_AUTH_SERVER_PATH,
  OAUTH_REGISTER_PATH,
  OAUTH_TOKEN_PATH,
  OAUTH_REVOKE_PATH,
];

///////////////////////////////////////////////////////////////////////////////
// RFC 9728 / RFC 8414 Metadata & WWW-Authenticate Challenge
///////////////////////////////////////////////////////////////////////////////

export interface ProtectedResourceMetadata {
  resource: string;
  authorization_servers: string[];
  scopes_supported: McpScope[];
  bearer_methods_supported: ['header'];
  resource_name: 'Kenning';
  resource_documentation: string;
}

export interface AuthorizationServerMetadata {
  issuer: string;
  authorization_endpoint: string;
  token_endpoint: string;
  registration_endpoint: string;
  revocation_endpoint: string;
  response_types_supported: ['code'];
  grant_types_supported: ['authorization_code', 'refresh_token'];
  token_endpoint_auth_methods_supported: ['none'];
  code_challenge_methods_supported: ['S256'];
  scopes_supported: McpScope[];
  client_id_metadata_document_supported: true;
}

export interface BearerChallengeInput {
  appUrl: string;
  error?: string;
  description?: string;
  scope?: string;
}

/** Builds RFC 9728 Protected Resource Metadata for Kenning's hosted MCP server. */
export function protectedResourceMetadata(appUrl: string): ProtectedResourceMetadata {
  const origin = canonicalOrigin(appUrl);
  return {
    resource: mcpResourceUrl(appUrl),
    authorization_servers: [origin],
    scopes_supported: [...MCP_SCOPES],
    bearer_methods_supported: ['header'],
    resource_name: 'Kenning',
    resource_documentation: origin,
  };
}

/** Builds RFC 8414 OAuth 2.1 Authorization Server Metadata with CIMD and PKCE S256 support. */
export function authorizationServerMetadata(appUrl: string): AuthorizationServerMetadata {
  const origin = canonicalOrigin(appUrl);
  return {
    issuer: origin,
    authorization_endpoint: `${origin}${OAUTH_AUTHORIZE_PATH}`,
    token_endpoint: `${origin}${OAUTH_TOKEN_PATH}`,
    registration_endpoint: `${origin}${OAUTH_REGISTER_PATH}`,
    revocation_endpoint: `${origin}${OAUTH_REVOKE_PATH}`,
    response_types_supported: ['code'],
    grant_types_supported: ['authorization_code', 'refresh_token'],
    token_endpoint_auth_methods_supported: ['none'],
    code_challenge_methods_supported: ['S256'],
    scopes_supported: [...MCP_SCOPES],
    client_id_metadata_document_supported: true,
  };
}

/** Builds an RFC 9728 / RFC 6750 `WWW-Authenticate` Bearer challenge header value. */
export function bearerChallengeHeader(input: BearerChallengeInput): string {
  const metadataUrl = `${canonicalOrigin(input.appUrl)}${WELL_KNOWN_PROTECTED_RESOURCE_PATH}`;
  const parts = [`realm="kenning"`, `resource_metadata="${escapeQuotedParam(metadataUrl)}"`];
  if (input.error !== undefined && input.error !== '') {
    parts.push(`error="${escapeQuotedParam(input.error)}"`);
  }
  if (input.description !== undefined && input.description !== '') {
    parts.push(`error_description="${escapeQuotedParam(input.description)}"`);
  }
  if (input.scope !== undefined && input.scope !== '') {
    parts.push(`scope="${escapeQuotedParam(input.scope)}"`);
  }
  return `Bearer ${parts.join(', ')}`;
}

function escapeQuotedParam(value: string): string {
  return value.replace(/[\r\n]/g, ' ').replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

///////////////////////////////////////////////////////////////////////////////
// CIMD + DCR Client Resolution
///////////////////////////////////////////////////////////////////////////////

export interface ResolvedOAuthClient {
  clientId: string;
  name: string;
  redirectUris: string[];
  source: 'cimd' | 'dcr';
}

export type ResolveOAuthClientResult =
  | { ok: true; client: ResolvedOAuthClient }
  | { ok: false; error: string };

export interface DnsLookupAddress {
  address: string;
  family: number;
}

export type DnsLookupAll = (hostname: string) => Promise<readonly DnsLookupAddress[]>;

export interface ResolveOAuthClientDeps {
  lookup?: DnsLookupAll;
  fetch?: typeof globalThis.fetch;
  now?: () => number;
  skipCache?: boolean;
}

interface CimdCacheEntry {
  client: ResolvedOAuthClient;
  expiresAt: number;
}

const cimdCache = new Map<string, CimdCacheEntry>();

/** Clears the in-memory CIMD client metadata cache. Intended for unit tests. */
export function clearCimdCache(): void {
  cimdCache.clear();
}

const cimdMetadataSchema = z.object({
  client_id: z.string(),
  client_name: z.string().trim().min(1).max(120),
  redirect_uris: z
    .array(z.string().refine(isAllowedRedirectUri, 'redirect_uri is not allowed'))
    .min(1)
    .max(10),
});

/**
 * Resolves an OAuth 2.1 client either by fetching its HTTPS Client ID Metadata Document (CIMD)
 * with DNS SSRF protection and a 10-minute LRU cache, or by querying `oauth_clients` (DCR).
 */
export async function resolveOAuthClient(
  db: Database | null,
  clientId: string,
  deps?: ResolveOAuthClientDeps,
): Promise<ResolveOAuthClientResult> {
  if (isCimdClientId(clientId)) {
    return resolveCimdClient(clientId, deps);
  }

  if (clientId.startsWith('https://') || clientId.startsWith('http://')) {
    return { ok: false, error: 'client_id URL is not an allowed HTTPS metadata document' };
  }

  if (db === null) {
    return { ok: false, error: 'unknown OAuth client' };
  }

  const [row] = await db
    .select({
      clientId: oauthClients.clientId,
      name: oauthClients.name,
      redirectUris: oauthClients.redirectUris,
    })
    .from(oauthClients)
    .where(eq(oauthClients.clientId, clientId))
    .limit(1);

  if (row === undefined) {
    return { ok: false, error: 'unknown OAuth client' };
  }

  return {
    ok: true,
    client: {
      clientId: row.clientId,
      name: row.name,
      redirectUris: row.redirectUris,
      source: 'dcr',
    },
  };
}

async function resolveCimdClient(
  clientId: string,
  deps?: ResolveOAuthClientDeps,
): Promise<ResolveOAuthClientResult> {
  const nowMs = (deps?.now ?? Date.now)();
  if (!deps?.skipCache) {
    const cached = readCimdCache(clientId, nowMs);
    if (cached !== null) return { ok: true, client: cached };
  }

  const parsedUrl = new URL(clientId);
  const lookup: DnsLookupAll = deps?.lookup ?? ((hostname) => dns.lookup(hostname, { all: true }));

  let addresses: readonly DnsLookupAddress[];
  try {
    addresses = await lookup(parsedUrl.hostname);
  } catch {
    return { ok: false, error: 'failed to resolve client metadata host' };
  }

  if (addresses.length === 0) {
    return { ok: false, error: 'client metadata host returned no DNS records' };
  }

  if (addresses.some((entry) => isPrivateOrReservedIp(entry.address))) {
    return { ok: false, error: 'client metadata host resolves to a private or reserved IP address' };
  }

  const fetchFn = deps?.fetch ?? globalThis.fetch;
  let response: globalThis.Response;
  try {
    response = await fetchFn(clientId, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      redirect: 'error',
      signal: AbortSignal.timeout(CIMD_FETCH_TIMEOUT_MS),
    });
  } catch {
    return { ok: false, error: 'failed to fetch client metadata document' };
  }

  if (!response.ok) {
    return { ok: false, error: `client metadata document returned HTTP ${response.status}` };
  }

  const bodyResult = await readResponseBodyWithLimit(response, CIMD_MAX_BODY_BYTES);
  if (!bodyResult.ok) return bodyResult;

  let jsonResult: ReturnType<typeof cimdMetadataSchema.safeParse>;
  try {
    jsonResult = cimdMetadataSchema.safeParse(JSON.parse(bodyResult.text));
  } catch {
    return { ok: false, error: 'client metadata document is not valid JSON' };
  }

  if (!jsonResult.success) {
    return { ok: false, error: 'client metadata document failed schema validation' };
  }

  if (jsonResult.data.client_id !== clientId) {
    return { ok: false, error: 'client_id in metadata document does not match client_id URL' };
  }

  const client: ResolvedOAuthClient = {
    clientId,
    name: jsonResult.data.client_name,
    redirectUris: jsonResult.data.redirect_uris,
    source: 'cimd',
  };

  if (!deps?.skipCache) {
    writeCimdCache(clientId, client, nowMs);
  }

  return { ok: true, client };
}

function readCimdCache(clientId: string, nowMs: number): ResolvedOAuthClient | null {
  const entry = cimdCache.get(clientId);
  if (entry === undefined) return null;
  if (entry.expiresAt <= nowMs) {
    cimdCache.delete(clientId);
    return null;
  }
  cimdCache.delete(clientId);
  cimdCache.set(clientId, entry);
  return entry.client;
}

function writeCimdCache(clientId: string, client: ResolvedOAuthClient, nowMs: number): void {
  if (cimdCache.has(clientId)) {
    cimdCache.delete(clientId);
  } else if (cimdCache.size >= CIMD_CACHE_MAX_ENTRIES) {
    const oldestKey = cimdCache.keys().next().value;
    if (oldestKey !== undefined) cimdCache.delete(oldestKey);
  }
  cimdCache.set(clientId, { client, expiresAt: nowMs + CIMD_CACHE_TTL_MS });
}

async function readResponseBodyWithLimit(
  response: globalThis.Response,
  maxBytes: number,
): Promise<{ ok: true; text: string } | { ok: false; error: string }> {
  const contentLengthHeader = response.headers.get('content-length');
  if (contentLengthHeader !== null && /^\d+$/.test(contentLengthHeader.trim())) {
    const declaredLength = Number(contentLengthHeader.trim());
    if (declaredLength > maxBytes) {
      return { ok: false, error: 'client metadata document exceeds maximum body size' };
    }
  }

  if (response.body === null) {
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.byteLength > maxBytes) {
      return { ok: false, error: 'client metadata document exceeds maximum body size' };
    }
    return { ok: true, text: new TextDecoder().decode(bytes) };
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  try {
    while (true) {
      const step = await reader.read();
      if (step.done) break;
      totalBytes += step.value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel();
        return { ok: false, error: 'client metadata document exceeds maximum body size' };
      }
      chunks.push(step.value);
    }
  } finally {
    reader.releaseLock();
  }

  const combined = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return { ok: true, text: new TextDecoder().decode(combined) };
}

///////////////////////////////////////////////////////////////////////////////
// Authorization Code, Refresh Rotation, DCR, and Revocation Flows
///////////////////////////////////////////////////////////////////////////////

export type OAuthErrorCode =
  | 'invalid_request'
  | 'invalid_client'
  | 'invalid_grant'
  | 'invalid_scope'
  | 'invalid_target'
  | 'invalid_client_metadata'
  | 'unsupported_grant_type'
  | 'rate_limit_exceeded'
  | 'server_error';

export interface OAuthTokenResponse {
  access_token: string;
  token_type: 'Bearer';
  expires_in: number;
  refresh_token: string;
  scope: string;
}

export type OAuthTokenExchangeResult =
  | { ok: true; token: OAuthTokenResponse }
  | { ok: false; error: OAuthErrorCode; description: string };

export interface IssueAuthorizationCodeInput {
  userId: number;
  clientId: string;
  clientName: string;
  redirectUri: string;
  codeChallenge: string;
  resource: string;
  scopes: readonly string[];
  now?: Date;
}

export interface ExchangeAuthorizationCodeInput {
  code: string;
  clientId: string;
  redirectUri: string;
  codeVerifier: string;
  resource?: string | null;
  expectedResource: string;
  now?: Date;
}

export interface ExchangeRefreshTokenInput {
  refreshToken: string;
  clientId: string;
  resource?: string | null;
  scope?: string | null;
  expectedResource: string;
  now?: Date;
}

export interface DcrRegistrationInput {
  client_name?: string;
  redirect_uris?: string[];
  grant_types?: string[];
  response_types?: string[];
  token_endpoint_auth_method?: string;
}

export interface RegisteredDcrClient {
  client_id: string;
  client_id_issued_at: number;
  client_name: string;
  redirect_uris: string[];
  grant_types: ('authorization_code' | 'refresh_token')[];
  response_types: ['code'];
  token_endpoint_auth_method: 'none';
}

export type RegisterDcrClientResult =
  | { ok: true; client: RegisteredDcrClient }
  | { ok: false; error: 'invalid_client_metadata'; description: string };

export interface RevokeOAuthTokenInput {
  token: string;
  clientId?: string;
  now?: Date;
}

const SUPPORTED_GRANT_TYPES = ['authorization_code', 'refresh_token'] as const;

const dcrRegistrationSchema = z.object({
  client_name: z.string().trim().min(1, 'client_name is required').max(120, 'client_name is too long'),
  redirect_uris: z
    .array(z.string().refine(isAllowedRedirectUri, 'redirect_uri is not allowed'))
    .min(1, 'at least one redirect_uri is required')
    .max(10, 'at most 10 redirect_uris are allowed'),
  grant_types: z
    .array(z.enum(SUPPORTED_GRANT_TYPES))
    .min(1)
    .refine((types) => types.includes('authorization_code'), 'grant_types must include authorization_code')
    .default(['authorization_code', 'refresh_token']),
  response_types: z
    .array(z.literal('code'))
    .min(1)
    .max(1)
    .default(['code']),
  token_endpoint_auth_method: z.literal('none').default('none'),
});

/** Issues a single-use 5-minute OAuth 2.1 authorization code (`kn_code_...`) bound to PKCE S256 and resource. */
export async function issueAuthorizationCode(db: Database, input: IssueAuthorizationCodeInput): Promise<string> {
  const parsedScopes = parseScopes(input.scopes);
  if (!parsedScopes.ok) {
    throw new Error(`Invalid OAuth scopes: ${parsedScopes.error}`);
  }
  if (!isAllowedRedirectUri(input.redirectUri)) {
    throw new Error('Invalid OAuth redirect_uri');
  }
  const codeChallenge = input.codeChallenge.trim();
  if (!/^[A-Za-z0-9_-]{43,128}$/.test(codeChallenge)) {
    throw new Error('Invalid PKCE S256 code_challenge');
  }
  const resource = input.resource.trim().replace(/\/+$/, '');
  if (resource === '') {
    throw new Error('OAuth resource must not be empty');
  }

  const at = input.now ?? new Date();
  const generated = generateMcpToken(MCP_TOKEN_PREFIXES.oauthCode);
  const expiresAt = new Date(at.getTime() + AUTH_CODE_TTL_MS);

  await db.insert(oauthCodes).values({
    codeHash: generated.tokenHash,
    userId: input.userId,
    clientId: input.clientId,
    clientName: input.clientName.trim().slice(0, 120) || 'OAuth client',
    redirectUri: input.redirectUri,
    codeChallenge,
    codeChallengeMethod: 'S256',
    resource,
    scopes: parsedScopes.scopes,
    expiresAt,
    createdAt: at,
  });

  return generated.rawToken;
}

/**
 * Atomically consumes a single-use authorization code, verifies client binding, redirect_uri,
 * PKCE S256 verifier, and RFC 8707 resource audience, then mints a 1-hour access token and
 * a 30-day refresh token in a fresh family.
 */
export async function exchangeAuthorizationCode(
  db: Database,
  input: ExchangeAuthorizationCodeInput,
): Promise<OAuthTokenExchangeResult> {
  if (
    input.code.trim() === '' ||
    input.clientId.trim() === '' ||
    input.redirectUri.trim() === '' ||
    input.codeVerifier.trim() === ''
  ) {
    return {
      ok: false,
      error: 'invalid_request',
      description: 'code, client_id, redirect_uri, and code_verifier are required',
    };
  }

  if (
    input.resource !== undefined &&
    input.resource !== null &&
    input.resource.trim() !== '' &&
    !matchesResource({ requested: input.resource, expected: input.expectedResource })
  ) {
    return {
      ok: false,
      error: 'invalid_target',
      description: 'requested resource does not match this MCP server',
    };
  }

  const at = input.now ?? new Date();
  const [consumed] = await db
    .update(oauthCodes)
    .set({ usedAt: at })
    .where(
      and(
        eq(oauthCodes.codeHash, sha256Hex(input.code)),
        isNull(oauthCodes.usedAt),
        gt(oauthCodes.expiresAt, at),
      ),
    )
    .returning();

  if (consumed === undefined) {
    return { ok: false, error: 'invalid_grant', description: 'authorization code is invalid, expired, or already used' };
  }

  if (consumed.clientId !== input.clientId) {
    return { ok: false, error: 'invalid_grant', description: 'client_id does not match authorization code' };
  }

  if (consumed.redirectUri !== input.redirectUri) {
    return { ok: false, error: 'invalid_grant', description: 'redirect_uri does not match authorization code' };
  }

  if (!verifyPkceS256({ verifier: input.codeVerifier, challenge: consumed.codeChallenge })) {
    return { ok: false, error: 'invalid_grant', description: 'PKCE code_verifier verification failed' };
  }

  if (
    consumed.resource.trim() === '' ||
    !matchesResource({ requested: consumed.resource, expected: input.expectedResource })
  ) {
    return { ok: false, error: 'invalid_grant', description: 'authorization code resource mismatch' };
  }

  if (!matchesResource({ requested: input.resource, expected: consumed.resource })) {
    return { ok: false, error: 'invalid_target', description: 'resource parameter does not match authorized resource' };
  }

  const [verifiedUser] = await db
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.id, consumed.userId), isNotNull(users.emailVerifiedAt)))
    .limit(1);

  if (verifiedUser === undefined) {
    return { ok: false, error: 'invalid_grant', description: 'account is not verified' };
  }

  const parsedScopes = parseScopes(consumed.scopes);
  if (!parsedScopes.ok) {
    return { ok: false, error: 'invalid_grant', description: 'stored authorization scopes are invalid' };
  }

  const token = await mintOAuthTokenPair(db, {
    userId: consumed.userId,
    clientId: consumed.clientId,
    clientName: consumed.clientName,
    resource: consumed.resource,
    scopes: parsedScopes.scopes,
    familyId: randomUUID(),
    at,
  });

  return { ok: true, token };
}

/**
 * Rotates an OAuth 2.1 refresh token with strict replay detection.
 * Replaying a rotated or revoked refresh token immediately revokes the entire token family
 * and all OAuth access tokens for `(userId, clientId)`.
 */
export async function exchangeRefreshToken(
  db: Database,
  input: ExchangeRefreshTokenInput,
): Promise<OAuthTokenExchangeResult> {
  if (input.refreshToken.trim() === '' || input.clientId.trim() === '') {
    return { ok: false, error: 'invalid_request', description: 'refresh_token and client_id are required' };
  }

  if (
    input.resource !== undefined &&
    input.resource !== null &&
    input.resource.trim() !== '' &&
    !matchesResource({ requested: input.resource, expected: input.expectedResource })
  ) {
    return {
      ok: false,
      error: 'invalid_target',
      description: 'requested resource does not match this MCP server',
    };
  }

  const at = input.now ?? new Date();
  const [row] = await db
    .select({
      id: oauthRefreshTokens.id,
      familyId: oauthRefreshTokens.familyId,
      userId: oauthRefreshTokens.userId,
      clientId: oauthRefreshTokens.clientId,
      clientName: oauthRefreshTokens.clientName,
      resource: oauthRefreshTokens.resource,
      scopes: oauthRefreshTokens.scopes,
      expiresAt: oauthRefreshTokens.expiresAt,
      rotatedAt: oauthRefreshTokens.rotatedAt,
      revokedAt: oauthRefreshTokens.revokedAt,
    })
    .from(oauthRefreshTokens)
    .innerJoin(users, and(eq(users.id, oauthRefreshTokens.userId), isNotNull(users.emailVerifiedAt)))
    .where(eq(oauthRefreshTokens.tokenHash, sha256Hex(input.refreshToken)))
    .limit(1);

  if (row === undefined) {
    return { ok: false, error: 'invalid_grant', description: 'invalid refresh token' };
  }

  if (row.rotatedAt !== null || row.revokedAt !== null) {
    await revokeOAuthFamily(db, { userId: row.userId, familyId: row.familyId, now: at });
    return { ok: false, error: 'invalid_grant', description: 'refresh token has already been used or revoked' };
  }

  if (row.expiresAt <= at) {
    return { ok: false, error: 'invalid_grant', description: 'refresh token has expired' };
  }

  if (row.clientId !== input.clientId) {
    return { ok: false, error: 'invalid_grant', description: 'client_id does not match refresh token' };
  }

  if (row.resource.trim() === '' || !matchesResource({ requested: row.resource, expected: input.expectedResource })) {
    return { ok: false, error: 'invalid_grant', description: 'refresh token resource mismatch' };
  }

  if (!matchesResource({ requested: input.resource, expected: row.resource })) {
    return { ok: false, error: 'invalid_target', description: 'resource parameter does not match grant resource' };
  }

  const grantedScopes = parseScopes(row.scopes);
  if (!grantedScopes.ok) {
    return { ok: false, error: 'invalid_grant', description: 'stored refresh token scopes are invalid' };
  }

  let nextScopes = grantedScopes.scopes;
  if (input.scope !== undefined && input.scope !== null && input.scope.trim() !== '') {
    const requestedScopes = parseScopes(input.scope.trim().split(/\s+/));
    if (!requestedScopes.ok) {
      return { ok: false, error: 'invalid_scope', description: requestedScopes.error };
    }
    const isSubset = requestedScopes.scopes.every((scope) => grantedScopes.scopes.includes(scope));
    if (!isSubset) {
      return { ok: false, error: 'invalid_scope', description: 'requested scope exceeds original grant' };
    }
    nextScopes = requestedScopes.scopes;
  }

  const accessGenerated = generateMcpToken(MCP_TOKEN_PREFIXES.oauthAccess);
  const refreshGenerated = generateMcpToken(MCP_TOKEN_PREFIXES.oauthRefresh);
  const accessExpiresAt = new Date(at.getTime() + ACCESS_TOKEN_TTL_SECONDS * 1000);
  const refreshExpiresAt = new Date(at.getTime() + REFRESH_TOKEN_TTL_DAYS * DAY_MS);

  const rotatedSuccess = await db.transaction(async (tx) => {
    const [rotated] = await tx
      .update(oauthRefreshTokens)
      .set({ rotatedAt: at })
      .where(
        and(
          eq(oauthRefreshTokens.id, row.id),
          isNull(oauthRefreshTokens.rotatedAt),
          isNull(oauthRefreshTokens.revokedAt),
        ),
      )
      .returning({ id: oauthRefreshTokens.id });

    if (rotated === undefined) {
      await tx
        .update(oauthRefreshTokens)
        .set({ revokedAt: at })
        .where(
          and(
            eq(oauthRefreshTokens.userId, row.userId),
            eq(oauthRefreshTokens.familyId, row.familyId),
            isNull(oauthRefreshTokens.revokedAt),
          ),
        );
      await tx
        .update(mcpTokens)
        .set({ revokedAt: at })
        .where(
          and(
            eq(mcpTokens.userId, row.userId),
            eq(mcpTokens.kind, 'oauth_access'),
            eq(mcpTokens.clientId, row.clientId),
            isNull(mcpTokens.revokedAt),
          ),
        );
      return false;
    }

    await tx.insert(mcpTokens).values({
      userId: row.userId,
      kind: 'oauth_access',
      clientId: row.clientId,
      label: row.clientName,
      prefix: accessGenerated.prefix,
      tokenHash: accessGenerated.tokenHash,
      resource: row.resource,
      scopes: nextScopes,
      expiresAt: accessExpiresAt,
      createdAt: at,
    });

    await tx.insert(oauthRefreshTokens).values({
      familyId: row.familyId,
      userId: row.userId,
      clientId: row.clientId,
      clientName: row.clientName,
      tokenHash: refreshGenerated.tokenHash,
      resource: row.resource,
      scopes: nextScopes,
      expiresAt: refreshExpiresAt,
      createdAt: at,
    });

    if (!isCimdClientId(row.clientId)) {
      await tx.update(oauthClients).set({ lastUsedAt: at }).where(eq(oauthClients.clientId, row.clientId));
    }

    return true;
  });

  if (!rotatedSuccess) {
    return { ok: false, error: 'invalid_grant', description: 'refresh token was concurrently rotated or revoked' };
  }

  return {
    ok: true,
    token: {
      access_token: accessGenerated.rawToken,
      token_type: 'Bearer',
      expires_in: ACCESS_TOKEN_TTL_SECONDS,
      refresh_token: refreshGenerated.rawToken,
      scope: nextScopes.join(' '),
    },
  };
}

async function mintOAuthTokenPair(
  db: Database,
  input: {
    userId: number;
    clientId: string;
    clientName: string;
    resource: string;
    scopes: readonly McpScope[];
    familyId: string;
    at: Date;
  },
): Promise<OAuthTokenResponse> {
  const accessGenerated = generateMcpToken(MCP_TOKEN_PREFIXES.oauthAccess);
  const refreshGenerated = generateMcpToken(MCP_TOKEN_PREFIXES.oauthRefresh);
  const accessExpiresAt = new Date(input.at.getTime() + ACCESS_TOKEN_TTL_SECONDS * 1000);
  const refreshExpiresAt = new Date(input.at.getTime() + REFRESH_TOKEN_TTL_DAYS * DAY_MS);

  await db.transaction(async (tx) => {
    await tx.insert(mcpTokens).values({
      userId: input.userId,
      kind: 'oauth_access',
      clientId: input.clientId,
      label: input.clientName,
      prefix: accessGenerated.prefix,
      tokenHash: accessGenerated.tokenHash,
      resource: input.resource,
      scopes: [...input.scopes],
      expiresAt: accessExpiresAt,
      createdAt: input.at,
    });

    await tx.insert(oauthRefreshTokens).values({
      familyId: input.familyId,
      userId: input.userId,
      clientId: input.clientId,
      clientName: input.clientName,
      tokenHash: refreshGenerated.tokenHash,
      resource: input.resource,
      scopes: [...input.scopes],
      expiresAt: refreshExpiresAt,
      createdAt: input.at,
    });

    if (!isCimdClientId(input.clientId)) {
      await tx.update(oauthClients).set({ lastUsedAt: input.at }).where(eq(oauthClients.clientId, input.clientId));
    }
  });

  return {
    access_token: accessGenerated.rawToken,
    token_type: 'Bearer',
    expires_in: ACCESS_TOKEN_TTL_SECONDS,
    refresh_token: refreshGenerated.rawToken,
    scope: input.scopes.join(' '),
  };
}

/** Validates and registers an RFC 7591 public OAuth client (`token_endpoint_auth_method: 'none'`). */
export async function registerDcrClient(
  db: Database,
  body: DcrRegistrationInput,
  now: Date = new Date(),
): Promise<RegisterDcrClientResult> {
  const parsed = dcrRegistrationSchema.safeParse(body);
  if (!parsed.success) {
    return {
      ok: false,
      error: 'invalid_client_metadata',
      description: z.prettifyError(parsed.error),
    };
  }

  const generated = generateMcpToken(MCP_TOKEN_PREFIXES.oauthClient);
  const clientId = generated.rawToken;
  const grantTypes = [...new Set(parsed.data.grant_types)];

  await db.insert(oauthClients).values({
    clientId,
    name: parsed.data.client_name,
    redirectUris: parsed.data.redirect_uris,
    grantTypes,
    tokenEndpointAuthMethod: 'none',
    createdAt: now,
    lastUsedAt: now,
  });

  return {
    ok: true,
    client: {
      client_id: clientId,
      client_id_issued_at: Math.floor(now.getTime() / 1000),
      client_name: parsed.data.client_name,
      redirect_uris: parsed.data.redirect_uris,
      grant_types: grantTypes,
      response_types: ['code'],
      token_endpoint_auth_method: 'none',
    },
  };
}

/** Revokes a matching PAT/access token or refresh token family per RFC 7009. */
export async function revokeOAuthToken(db: Database, input: RevokeOAuthTokenInput): Promise<boolean> {
  const rawToken = input.token.trim();
  if (rawToken === '') return false;

  const at = input.now ?? new Date();
  const tokenHash = sha256Hex(rawToken);

  const [bearer] = await db
    .select({
      id: mcpTokens.id,
      clientId: mcpTokens.clientId,
      revokedAt: mcpTokens.revokedAt,
    })
    .from(mcpTokens)
    .where(eq(mcpTokens.tokenHash, tokenHash))
    .limit(1);

  if (bearer !== undefined) {
    if (input.clientId !== undefined && bearer.clientId !== null && bearer.clientId !== input.clientId) {
      return false;
    }
    if (bearer.revokedAt !== null) return false;
    await db
      .update(mcpTokens)
      .set({ revokedAt: at })
      .where(and(eq(mcpTokens.id, bearer.id), isNull(mcpTokens.revokedAt)));
    return true;
  }

  const [refresh] = await db
    .select({
      userId: oauthRefreshTokens.userId,
      familyId: oauthRefreshTokens.familyId,
      clientId: oauthRefreshTokens.clientId,
    })
    .from(oauthRefreshTokens)
    .where(eq(oauthRefreshTokens.tokenHash, tokenHash))
    .limit(1);

  if (refresh === undefined) return false;
  if (input.clientId !== undefined && refresh.clientId !== input.clientId) return false;

  return revokeOAuthFamily(db, { userId: refresh.userId, familyId: refresh.familyId, now: at });
}

///////////////////////////////////////////////////////////////////////////////
// Express Router (`/.well-known/*`, `/oauth/register`, `/oauth/token`, `/oauth/revoke`)
///////////////////////////////////////////////////////////////////////////////

export interface OAuthRouterDeps {
  getDb?: () => Database;
  appUrl?: () => string;
  isEnabled?: () => boolean;
  now?: () => Date;
  onExchangeAuthorizationCode?: (input: ExchangeAuthorizationCodeInput) => Promise<OAuthTokenExchangeResult>;
  onExchangeRefreshToken?: (input: ExchangeRefreshTokenInput) => Promise<OAuthTokenExchangeResult>;
  onRegisterDcrClient?: (body: DcrRegistrationInput, now: Date) => Promise<RegisterDcrClientResult>;
  onRevokeOAuthToken?: (input: RevokeOAuthTokenInput) => Promise<boolean>;
}

const grantTypeEnvelopeSchema = z.object({
  grant_type: z.string().min(1),
});

const authCodeTokenBodySchema = z.object({
  grant_type: z.literal('authorization_code'),
  code: z.string().min(1, 'code is required'),
  client_id: z.string().min(1, 'client_id is required'),
  redirect_uri: z.string().min(1, 'redirect_uri is required'),
  code_verifier: z.string().min(1, 'code_verifier is required'),
  resource: z.string().optional(),
});

const refreshTokenBodySchema = z.object({
  grant_type: z.literal('refresh_token'),
  refresh_token: z.string().min(1, 'refresh_token is required'),
  client_id: z.string().min(1, 'client_id is required'),
  resource: z.string().optional(),
  scope: z.string().optional(),
});

const revokeTokenBodySchema = z.object({
  token: z.string().min(1),
  client_id: z.string().min(1).optional(),
});

/**
 * Creates the Express router for OAuth 2.1 discovery (`/.well-known/*`), dynamic client
 * registration (`/oauth/register`), token exchange (`/oauth/token`), and revocation (`/oauth/revoke`).
 * Returns 404 on all registered OAuth routes when `CONFIG.mcp.enabled` is false.
 */
export function createOAuthRouter(deps?: OAuthRouterDeps): Router {
  const router = express.Router();
  const getDb = deps?.getDb ?? getRawDb;
  const getAppUrl = deps?.appUrl ?? (() => CONFIG.app.url);
  const isEnabled = deps?.isEnabled ?? (() => CONFIG.mcp.enabled);
  const now = deps?.now ?? (() => new Date());

  const runExchangeCode =
    deps?.onExchangeAuthorizationCode ?? ((input) => exchangeAuthorizationCode(getDb(), input));
  const runExchangeRefresh = deps?.onExchangeRefreshToken ?? ((input) => exchangeRefreshToken(getDb(), input));
  const runRegisterDcr = deps?.onRegisterDcrClient ?? ((body, at) => registerDcrClient(getDb(), body, at));
  const runRevoke = deps?.onRevokeOAuthToken ?? ((input) => revokeOAuthToken(getDb(), input));

  const parseJson = express.json({ limit: '32kb' });
  const parseForm = express.urlencoded({ extended: false, limit: '32kb' });

  // Gate and CORS apply strictly to the OAuth/well-known paths so mounting at `/` never intercepts app pages.
  router.all(OAUTH_ROUTER_PATHS, (req, res, next) => {
    if (!isEnabled()) {
      res.status(404).json({ error: 'not_found' });
      return;
    }
    setOAuthCorsHeaders(res);
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  router.get(WELL_KNOWN_PROTECTED_RESOURCE_PATH, (_req, res) => {
    res.status(200).json(protectedResourceMetadata(getAppUrl()));
  });

  router.get(WELL_KNOWN_PROTECTED_RESOURCE_MCP_PATH, (_req, res) => {
    res.status(200).json(protectedResourceMetadata(getAppUrl()));
  });

  router.get(WELL_KNOWN_AUTH_SERVER_PATH, (_req, res) => {
    res.status(200).json(authorizationServerMetadata(getAppUrl()));
  });

  router.post(
    OAUTH_REGISTER_PATH,
    parseJson,
    wrapAsync(async (req, res) => {
      setNoStoreHeaders(res);
      if (enforceRateLimit(req, res, 'oauth:register', REGISTER_RATE_LIMIT)) return;

      const parsed = dcrRegistrationSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: 'invalid_client_metadata',
          error_description: z.prettifyError(parsed.error),
        });
        return;
      }

      const result = await runRegisterDcr(parsed.data, now());
      if (!result.ok) {
        res.status(400).json({ error: result.error, error_description: result.description });
        return;
      }

      res.status(201).json(result.client);
    }),
  );

  router.post(
    OAUTH_TOKEN_PATH,
    parseForm,
    parseJson,
    wrapAsync(async (req, res) => {
      setNoStoreHeaders(res);
      if (enforceRateLimit(req, res, 'oauth:token', TOKEN_RATE_LIMIT)) return;

      const envelope = grantTypeEnvelopeSchema.safeParse(req.body);
      if (!envelope.success) {
        res.status(400).json({ error: 'invalid_request', error_description: 'grant_type is required' });
        return;
      }

      const expectedResource = mcpResourceUrl(getAppUrl());
      const at = now();

      if (envelope.data.grant_type === 'authorization_code') {
        const parsed = authCodeTokenBodySchema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({
            error: 'invalid_request',
            error_description: z.prettifyError(parsed.error),
          });
          return;
        }
        const result = await runExchangeCode({
          code: parsed.data.code,
          clientId: parsed.data.client_id,
          redirectUri: parsed.data.redirect_uri,
          codeVerifier: parsed.data.code_verifier,
          resource: parsed.data.resource,
          expectedResource,
          now: at,
        });
        sendTokenExchangeResult(res, result);
        return;
      }

      if (envelope.data.grant_type === 'refresh_token') {
        const parsed = refreshTokenBodySchema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({
            error: 'invalid_request',
            error_description: z.prettifyError(parsed.error),
          });
          return;
        }
        const result = await runExchangeRefresh({
          refreshToken: parsed.data.refresh_token,
          clientId: parsed.data.client_id,
          resource: parsed.data.resource,
          scope: parsed.data.scope,
          expectedResource,
          now: at,
        });
        sendTokenExchangeResult(res, result);
        return;
      }

      res.status(400).json({
        error: 'unsupported_grant_type',
        error_description: 'only authorization_code and refresh_token grants are supported',
      });
    }),
  );

  router.post(
    OAUTH_REVOKE_PATH,
    parseForm,
    parseJson,
    wrapAsync(async (req, res) => {
      setNoStoreHeaders(res);
      if (enforceRateLimit(req, res, 'oauth:revoke', REVOKE_RATE_LIMIT)) return;

      const parsed = revokeTokenBodySchema.safeParse(req.body);
      if (parsed.success) {
        await runRevoke({
          token: parsed.data.token,
          clientId: parsed.data.client_id,
          now: now(),
        });
      }

      // Per RFC 7009 Section 2.2, return 200 whether the token existed, was already revoked, or was invalid.
      res.status(200).json({});
    }),
  );

  // Scoped JSON error handler for malformed JSON bodies or unexpected handler failures on OAuth routes.
  router.use((err: Error, req: Request, res: Response, _next: NextFunction) => {
    setNoStoreHeaders(res);
    if (req.path === OAUTH_REVOKE_PATH) {
      res.status(200).json({});
      return;
    }
    if (err instanceof SyntaxError) {
      res.status(400).json({ error: 'invalid_request', error_description: 'malformed JSON request body' });
      return;
    }
    log.error('OAuth router error', { path: req.path, reason: err.message });
    res.status(500).json({ error: 'server_error', error_description: 'internal server error' });
  });

  return router;
}

function setOAuthCorsHeaders(res: Response): void {
  res.setHeader('Access-Control-Allow-Origin', CORS_ALLOW_ORIGIN);
  res.setHeader('Access-Control-Allow-Methods', CORS_ALLOW_METHODS);
  res.setHeader('Access-Control-Allow-Headers', CORS_ALLOW_HEADERS);
}

function setNoStoreHeaders(res: Response): void {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Pragma', 'no-cache');
}

function sendTokenExchangeResult(res: Response, result: OAuthTokenExchangeResult): void {
  if (!result.ok) {
    res.status(400).json({ error: result.error, error_description: result.description });
    return;
  }
  res.status(200).json(result.token);
}

function enforceRateLimit(
  req: Request,
  res: Response,
  bucketPrefix: string,
  policy: { readonly limit: number; readonly windowMs: number },
): boolean {
  const retryAfter = spendRequest({
    key: `${bucketPrefix}:${expressClientNetwork(req)}`,
    limit: policy.limit,
    windowMs: policy.windowMs,
  });
  if (retryAfter === null) return false;
  res.setHeader('Retry-After', String(retryAfter));
  res.status(429).json({
    error: 'rate_limit_exceeded',
    error_description: 'too many requests',
  });
  return true;
}

function expressClientNetwork(req: Request): string {
  const header = req.headers[CLIENT_IP_HEADER];
  const address = Array.isArray(header) ? header[0] : header;
  if (address !== undefined && address !== '') return networkOf(address);
  if (req.ip !== undefined && req.ip !== '') return networkOf(req.ip);
  return 'unknown';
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
    setNoStoreHeaders(res);
    if (req.path === OAUTH_REVOKE_PATH) {
      res.status(200).json({});
      return;
    }
    log.error('OAuth router error', {
      path: req.path,
      reason: cause instanceof Error ? cause.message : String(cause),
    });
    res.status(500).json({ error: 'server_error', error_description: 'internal server error' });
  }
}
