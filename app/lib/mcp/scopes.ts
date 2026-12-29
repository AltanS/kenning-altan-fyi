/**
 * Pure MCP scope, token-format, resource-audience (RFC 8707), PKCE S256, and
 * CIMD / redirect URL safety helpers. Zero database or network dependencies.
 */
import { createHash, timingSafeEqual } from 'node:crypto';
import { isIP } from 'node:net';

export const MCP_SCOPES = ['curriculum:read', 'progress:read', 'practice:write', 'courses:write'] as const;
export type McpScope = (typeof MCP_SCOPES)[number];

export const DEFAULT_OAUTH_SCOPES: readonly McpScope[] = [
  'curriculum:read',
  'progress:read',
  'practice:write',
  'courses:write',
];

const SCOPE_SET = new Set<string>(MCP_SCOPES);

export const MCP_TOKEN_PREFIXES = {
  pat: 'kn_pat_',
  oauthAccess: 'kn_at_',
  oauthRefresh: 'kn_rt_',
  oauthCode: 'kn_code_',
  oauthClient: 'kn_cli_',
} as const;

export const MCP_HTTP_PATH = '/mcp';
export const MCP_PUBLIC_HTTP_PATH = '/mcp/public';
export const OAUTH_AUTHORIZE_PATH = '/oauth/authorize';
export const OAUTH_TOKEN_PATH = '/oauth/token';
export const OAUTH_REGISTER_PATH = '/oauth/register';
export const OAUTH_REVOKE_PATH = '/oauth/revoke';
export const WELL_KNOWN_PROTECTED_RESOURCE_PATH = '/.well-known/oauth-protected-resource';
export const WELL_KNOWN_PROTECTED_RESOURCE_MCP_PATH = '/.well-known/oauth-protected-resource/mcp';
export const WELL_KNOWN_AUTH_SERVER_PATH = '/.well-known/oauth-authorization-server';

/** Canonical origin without trailing slash. */
export function canonicalOrigin(appUrl: string): string {
  return appUrl.replace(/\/+$/, '');
}

/** Canonical RFC 8707 resource identifier for Kenning's authenticated MCP server. */
export function mcpResourceUrl(appUrl: string): string {
  return `${canonicalOrigin(appUrl)}${MCP_HTTP_PATH}`;
}

/** Validates and deduplicates an array of scope strings. Rejects empty or unknown scopes. */
export function parseScopes(raw: readonly string[]): { ok: true; scopes: McpScope[] } | { ok: false; error: string } {
  const deduped: McpScope[] = [];
  const seen = new Set<string>();
  for (const entry of raw) {
    const scope = entry.trim();
    if (scope === '') continue;
    if (!SCOPE_SET.has(scope)) return { ok: false, error: `unknown scope: ${scope}` };
    if (seen.has(scope)) continue;
    seen.add(scope);
    const matched = MCP_SCOPES.find((candidate) => candidate === scope);
    if (matched !== undefined) deduped.push(matched);
  }
  if (deduped.length === 0) return { ok: false, error: 'at least one scope is required' };
  return { ok: true, scopes: deduped };
}

/** Parses a space-delimited OAuth `scope` string. Empty or missing falls back to `DEFAULT_OAUTH_SCOPES`. */
export function parseOAuthScopeString(raw: string | null | undefined): { ok: true; scopes: McpScope[] } | { ok: false; error: string } {
  if (raw === undefined || raw === null || raw.trim() === '') {
    return { ok: true, scopes: [...DEFAULT_OAUTH_SCOPES] };
  }
  return parseScopes(raw.trim().split(/\s+/));
}

/** True when `granted` carries `required`. */
export function hasScope(granted: readonly string[], required: McpScope): boolean {
  return granted.includes(required);
}

/** SHA-256 hex digest used to store opaque tokens and auth codes without plaintext. */
export function sha256Hex(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

/** Computes a PKCE S256 challenge (`BASE64URL(SHA256(verifier))`). */
export function pkceChallengeS256(verifier: string): string {
  return createHash('sha256').update(verifier, 'ascii').digest('base64url');
}

/** Constant-time verification of a PKCE S256 `code_verifier` against a stored `code_challenge`. */
export function verifyPkceS256({ verifier, challenge }: { verifier: string; challenge: string }): boolean {
  // RFC 7636: verifier is 43..128 unreserved ASCII chars `[A-Za-z0-9\-._~]`.
  if (verifier.length < 43 || verifier.length > 128) return false;
  if (!/^[A-Za-z0-9\-._~]+$/.test(verifier)) return false;
  const computed = Buffer.from(pkceChallengeS256(verifier), 'utf8');
  const expected = Buffer.from(challenge, 'utf8');
  if (computed.length !== expected.length) return false;
  return timingSafeEqual(computed, expected);
}

/** Normalizes a resource URI (RFC 8707) by stripping trailing slash on the path and checking exact match. */
export function matchesResource({ requested, expected }: { requested: string | null | undefined; expected: string }): boolean {
  if (requested === undefined || requested === null || requested.trim() === '') return true;
  try {
    const reqUrl = new URL(requested);
    const expUrl = new URL(expected);
    if (reqUrl.hash !== '' || reqUrl.search !== '') return false;
    const reqNorm = `${reqUrl.origin}${reqUrl.pathname.replace(/\/+$/, '')}`;
    const expNorm = `${expUrl.origin}${expUrl.pathname.replace(/\/+$/, '')}`;
    return reqNorm === expNorm;
  } catch {
    return false;
  }
}

/**
 * Checks whether an IPv4 or IPv6 literal is loopback, link-local, private, CGNAT, or metadata.
 * Used to block SSRF when fetching OAuth Client ID Metadata Documents (CIMD).
 */
export function isPrivateOrReservedIp(ip: string): boolean {
  const normalized = ip.toLowerCase().replace(/^::ffff:/, '');
  const version = isIP(normalized);
  if (version === 4) {
    const parts = normalized.split('.').map(Number);
    const [a = 0, b = 0] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 192 && b === 0) return true;
    if (a === 198 && (b === 18 || b === 19)) return true;
    if (a >= 224) return true;
    return false;
  }
  if (version === 6) {
    if (normalized === '::' || normalized === '::1') return true;
    if (normalized.startsWith('fc') || normalized.startsWith('fd')) return true;
    if (normalized.startsWith('fe8') || normalized.startsWith('fe9') || normalized.startsWith('fea') || normalized.startsWith('feb')) {
      return true;
    }
    if (normalized.startsWith('ff')) return true;
    return false;
  }
  return true;
}

/** True when `clientId` is a syntactically valid HTTPS Client ID Metadata Document URL (CIMD). */
export function isCimdClientId(clientId: string): boolean {
  if (!clientId.startsWith('https://')) return false;
  try {
    const url = new URL(clientId);
    if (url.protocol !== 'https:') return false;
    if (url.username !== '' || url.password !== '') return false;
    if (url.hash !== '') return false;
    if (url.pathname === '' || url.pathname === '/') return false;
    const host = url.hostname.toLowerCase();
    if (host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) return false;
    if (isIP(host) !== 0 && isPrivateOrReservedIp(host)) return false;
    return true;
  } catch {
    return false;
  }
}

/**
 * Validates an OAuth 2.1 `redirect_uri`:
 * - HTTPS URLs with no fragment or credentials
 * - `http://127.0.0.1[:port]/...`, `http://[::1][:port]/...`, or `http://localhost[:port]/...` for native/CLI apps
 * - Custom native app URI schemes (e.g. `cursor://...`, `vscode://...`) without `javascript:`/`data:`/`vbscript:`/`file:`
 */
export function isAllowedRedirectUri(uri: string): boolean {
  try {
    const parsed = new URL(uri);
    if (parsed.hash !== '' || parsed.username !== '' || parsed.password !== '') return false;
    if (parsed.protocol === 'https:') return true;
    if (parsed.protocol === 'http:') {
      const host = parsed.hostname.toLowerCase();
      return host === '127.0.0.1' || host === 'localhost' || host === '[::1]' || host === '::1';
    }
    const blocked = new Set(['javascript:', 'data:', 'vbscript:', 'file:', 'blob:']);
    return !blocked.has(parsed.protocol) && /^[a-z][a-z0-9+.-]*:$/.test(parsed.protocol);
  } catch {
    return false;
  }
}

/** Origin (or scheme) suitable for CSP `form-action` when redirecting back to `redirectUri`. */
export function formActionSourceForRedirect(redirectUri: string): string | null {
  if (!isAllowedRedirectUri(redirectUri)) return null;
  try {
    const parsed = new URL(redirectUri);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') return parsed.origin;
    return parsed.protocol;
  } catch {
    return null;
  }
}

/** Builds a safe virtual sync device id from a token prefix (`mcp:<prefix>`, max 64 ASCII chars). */
export function mcpDeviceId(prefix: string): string {
  const safe = prefix.replace(/[^a-zA-Z0-9._-]/g, '').slice(0, 48);
  return `mcp:${safe || 'agent'}`;
}
