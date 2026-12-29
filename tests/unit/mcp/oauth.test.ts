/**
 * Unit tests for OAuth 2.1 metadata builders, WWW-Authenticate challenges,
 * CIMD client resolution (including DNS SSRF and body size guards), and the
 * Express OAuth router HTTP flows.
 */
import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';

import express, { type Express } from 'express';
import { z } from 'zod';

import {
  authorizationServerMetadata,
  bearerChallengeHeader,
  clearCimdCache,
  createOAuthRouter,
  protectedResourceMetadata,
  resolveOAuthClient,
  type DnsLookupAddress,
  type OAuthRouterDeps,
} from '#app/lib/mcp/oauth.server';
import { MCP_SCOPES } from '#app/lib/mcp/scopes';
import { resetRateLimits } from '#app/middleware/rate-limit';
import { listening } from '../shell/listen';

const TEST_APP_URL = 'https://kenning.altan.fyi/';
const PUBLIC_DNS: readonly DnsLookupAddress[] = [{ address: '93.184.216.34', family: 4 }];

const oauthErrorEnvelopeSchema = z.object({
  error: z.string(),
  error_description: z.string().optional(),
});

const tokenResponseSchema = z.object({
  access_token: z.string(),
  token_type: z.literal('Bearer'),
  expires_in: z.number(),
  refresh_token: z.string(),
  scope: z.string(),
});

function buildOAuthApp(deps?: OAuthRouterDeps): Express {
  const app = express();
  app.use(createOAuthRouter({ appUrl: () => TEST_APP_URL, ...deps }));
  app.get('/healthcheck', (_req, res) => {
    res.status(200).json({ ok: true });
  });
  return app;
}

describe('OAuth 2.1 metadata and WWW-Authenticate builders', () => {
  it('builds RFC 9728 protected resource metadata with canonical origin', () => {
    const metadata = protectedResourceMetadata('https://kenning.altan.fyi///');

    assert.deepEqual(metadata, {
      resource: 'https://kenning.altan.fyi/mcp',
      authorization_servers: ['https://kenning.altan.fyi'],
      scopes_supported: [...MCP_SCOPES],
      bearer_methods_supported: ['header'],
      resource_name: 'Kenning',
      resource_documentation: 'https://kenning.altan.fyi',
    });
  });

  it('builds RFC 8414 authorization server metadata with PKCE S256 and CIMD enabled', () => {
    const metadata = authorizationServerMetadata('https://kenning.altan.fyi/');

    assert.deepEqual(metadata, {
      issuer: 'https://kenning.altan.fyi',
      authorization_endpoint: 'https://kenning.altan.fyi/oauth/authorize',
      token_endpoint: 'https://kenning.altan.fyi/oauth/token',
      registration_endpoint: 'https://kenning.altan.fyi/oauth/register',
      revocation_endpoint: 'https://kenning.altan.fyi/oauth/revoke',
      response_types_supported: ['code'],
      grant_types_supported: ['authorization_code', 'refresh_token'],
      token_endpoint_auth_methods_supported: ['none'],
      code_challenge_methods_supported: ['S256'],
      scopes_supported: [...MCP_SCOPES],
      client_id_metadata_document_supported: true,
    });
  });

  it('formats RFC 9728 WWW-Authenticate Bearer challenge headers cleanly', () => {
    const base = bearerChallengeHeader({ appUrl: TEST_APP_URL });
    assert.equal(
      base,
      'Bearer realm="kenning", resource_metadata="https://kenning.altan.fyi/.well-known/oauth-protected-resource"',
    );

    const detailed = bearerChallengeHeader({
      appUrl: TEST_APP_URL,
      error: 'insufficient_scope',
      description: 'Need "practice:write"\nfor tool',
      scope: 'practice:write',
    });
    assert.equal(
      detailed,
      'Bearer realm="kenning", resource_metadata="https://kenning.altan.fyi/.well-known/oauth-protected-resource", error="insufficient_scope", error_description="Need \\"practice:write\\" for tool", scope="practice:write"',
    );
  });
});

describe('CIMD client resolution', () => {
  beforeEach(() => {
    clearCimdCache();
  });

  afterEach(() => {
    clearCimdCache();
  });

  it('resolves valid HTTPS CIMD metadata and caches it for 10 minutes', async () => {
    const clientId = 'https://client.example.com/oauth/client-metadata.json';
    let fetchCalls = 0;
    let currentTime = 1_700_000_000_000;

    const fakeFetch: typeof globalThis.fetch = async (input, init) => {
      fetchCalls += 1;
      assert.equal(input, clientId);
      assert.equal(init?.redirect, 'error');
      return new Response(
        JSON.stringify({
          client_id: clientId,
          client_name: 'Example MCP Client',
          redirect_uris: ['https://client.example.com/callback', 'http://127.0.0.1:4321/cb'],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    };

    const first = await resolveOAuthClient(null, clientId, {
      lookup: async () => PUBLIC_DNS,
      fetch: fakeFetch,
      now: () => currentTime,
    });
    assert.deepEqual(first, {
      ok: true,
      client: {
        clientId,
        name: 'Example MCP Client',
        redirectUris: ['https://client.example.com/callback', 'http://127.0.0.1:4321/cb'],
        source: 'cimd',
      },
    });
    assert.equal(fetchCalls, 1);

    // Within 10-minute TTL, serves from LRU cache without fetching again.
    currentTime += 5 * 60 * 1000;
    const second = await resolveOAuthClient(null, clientId, {
      lookup: async () => PUBLIC_DNS,
      fetch: fakeFetch,
      now: () => currentTime,
    });
    assert.equal(second.ok, true);
    assert.equal(fetchCalls, 1);

    // Past 10-minute TTL, re-fetches metadata.
    currentTime += 6 * 60 * 1000;
    const third = await resolveOAuthClient(null, clientId, {
      lookup: async () => PUBLIC_DNS,
      fetch: fakeFetch,
      now: () => currentTime,
    });
    assert.equal(third.ok, true);
    assert.equal(fetchCalls, 2);
  });

  it('rejects CIMD metadata when client_id in JSON does not match URL', async () => {
    const clientId = 'https://client.example.com/oauth/client.json';
    const result = await resolveOAuthClient(null, clientId, {
      lookup: async () => PUBLIC_DNS,
      fetch: async () =>
        new Response(
          JSON.stringify({
            client_id: 'https://other.example.com/oauth/client.json',
            client_name: 'Spoofed Client',
            redirect_uris: ['https://client.example.com/cb'],
          }),
          { status: 200 },
        ),
    });

    assert.equal(result.ok, false);
    assert.match(result.error, /does not match/i);
  });

  it('blocks SSRF when DNS resolves to any private, loopback, link-local, or reserved IP', async () => {
    const clientId = 'https://ssrf.example.com/client.json';
    const blockedCases: readonly (readonly DnsLookupAddress[])[] = [
      [{ address: '127.0.0.1', family: 4 }],
      [{ address: '10.0.0.42', family: 4 }],
      [{ address: '169.254.169.254', family: 4 }],
      [{ address: '100.64.0.1', family: 4 }],
      [{ address: '::1', family: 6 }],
      [{ address: 'fc00::1', family: 6 }],
      [
        { address: '93.184.216.34', family: 4 },
        { address: '192.168.1.10', family: 4 },
      ],
    ];

    for (const addresses of blockedCases) {
      let fetchCalled = false;
      const result = await resolveOAuthClient(null, clientId, {
        lookup: async () => addresses,
        fetch: async () => {
          fetchCalled = true;
          return new Response('{}', { status: 200 });
        },
        skipCache: true,
      });

      assert.equal(result.ok, false);
      assert.equal(fetchCalled, false, `fetch must not run for addresses: ${JSON.stringify(addresses)}`);
    }
  });

  it('rejects CIMD when DNS returns no addresses', async () => {
    let fetchCalled = false;
    const result = await resolveOAuthClient(null, 'https://empty.example.com/client.json', {
      lookup: async () => [],
      fetch: async () => {
        fetchCalled = true;
        return new Response('{}', { status: 200 });
      },
    });

    assert.equal(result.ok, false);
    assert.equal(fetchCalled, false);
  });

  it('rejects oversized CIMD bodies over 32 KiB (declared and streamed)', async () => {
    const clientId = 'https://large.example.com/client.json';
    const hugeName = 'a'.repeat(40 * 1024);
    const hugePayload = JSON.stringify({
      client_id: clientId,
      client_name: hugeName,
      redirect_uris: ['https://large.example.com/cb'],
    });

    // Case 1: oversized Content-Length header
    const byHeader = await resolveOAuthClient(null, clientId, {
      lookup: async () => PUBLIC_DNS,
      fetch: async () =>
        new Response(hugePayload, {
          status: 200,
          headers: { 'Content-Length': String(Buffer.byteLength(hugePayload)) },
        }),
      skipCache: true,
    });
    assert.equal(byHeader.ok, false);
    assert.match(byHeader.error, /maximum body size/i);

    // Case 2: streamed body without Content-Length
    const streamed = new ReadableStream<Uint8Array>({
      start(controller) {
        const encoded = new TextEncoder().encode(hugePayload);
        controller.enqueue(encoded.subarray(0, 20_000));
        controller.enqueue(encoded.subarray(20_000));
        controller.close();
      },
    });
    const byStream = await resolveOAuthClient(null, clientId, {
      lookup: async () => PUBLIC_DNS,
      fetch: async () => new Response(streamed, { status: 200 }),
      skipCache: true,
    });
    assert.equal(byStream.ok, false);
    assert.match(byStream.error, /maximum body size/i);
  });

  it('rejects CIMD metadata containing disallowed redirect URIs', async () => {
    const clientId = 'https://bad-redirect.example.com/client.json';
    const badRedirects = [
      'javascript:alert(1)',
      'http://remote.example.com/cb',
      'https://user:pass@remote.example.com/cb',
      'https://remote.example.com/cb#fragment',
    ];

    for (const redirectUri of badRedirects) {
      const result = await resolveOAuthClient(null, clientId, {
        lookup: async () => PUBLIC_DNS,
        fetch: async () =>
          new Response(
            JSON.stringify({
              client_id: clientId,
              client_name: 'Bad Redirect Client',
              redirect_uris: [redirectUri],
            }),
            { status: 200 },
          ),
        skipCache: true,
      });

      assert.equal(result.ok, false, `expected rejection for redirect_uri: ${redirectUri}`);
    }
  });

  it('rejects non-HTTPS or localhost CIMD URLs before DNS or fetch', async () => {
    let lookupCalled = false;
    let fetchCalled = false;

    for (const badClientId of ['http://client.example.com/meta.json', 'https://localhost/meta.json']) {
      const result = await resolveOAuthClient(null, badClientId, {
        lookup: async () => {
          lookupCalled = true;
          return PUBLIC_DNS;
        },
        fetch: async () => {
          fetchCalled = true;
          return new Response('{}', { status: 200 });
        },
      });
      assert.equal(result.ok, false);
    }

    assert.equal(lookupCalled, false);
    assert.equal(fetchCalled, false);
  });
});

describe('OAuth Express router HTTP flows', () => {
  let savedMcpEnabled: string | undefined;

  beforeEach(() => {
    savedMcpEnabled = process.env.MCP_ENABLED;
    resetRateLimits();
  });

  afterEach(() => {
    if (savedMcpEnabled === undefined) {
      delete process.env.MCP_ENABLED;
    } else {
      process.env.MCP_ENABLED = savedMcpEnabled;
    }
    resetRateLimits();
  });

  it('returns 404 on every OAuth and well-known route when MCP_ENABLED=false without blocking app routes', async () => {
    process.env.MCP_ENABLED = 'false';

    await listening(buildOAuthApp(), async (origin) => {
      const checks = await Promise.all([
        fetch(`${origin}/.well-known/oauth-protected-resource`),
        fetch(`${origin}/.well-known/oauth-protected-resource/mcp`),
        fetch(`${origin}/.well-known/oauth-authorization-server`),
        fetch(`${origin}/oauth/register`, { method: 'POST' }),
        fetch(`${origin}/oauth/token`, { method: 'POST' }),
        fetch(`${origin}/oauth/revoke`, { method: 'POST' }),
        fetch(`${origin}/oauth/token`, { method: 'OPTIONS' }),
      ]);

      for (const response of checks) {
        assert.equal(response.status, 404);
      }

      const health = await fetch(`${origin}/healthcheck`);
      assert.equal(health.status, 200);
    });
  });

  it('serves discovery metadata and handles CORS preflight when MCP_ENABLED=true', async () => {
    process.env.MCP_ENABLED = 'true';

    await listening(buildOAuthApp(), async (origin) => {
      const pr = await fetch(`${origin}/.well-known/oauth-protected-resource`);
      assert.equal(pr.status, 200);
      assert.equal(pr.headers.get('access-control-allow-origin'), '*');
      assert.equal(pr.headers.get('access-control-allow-methods'), 'GET, POST, OPTIONS');
      assert.match(pr.headers.get('access-control-allow-headers') ?? '', /Mcp-Session-Id/);
      assert.deepEqual(await pr.json(), protectedResourceMetadata(TEST_APP_URL));

      const prMcp = await fetch(`${origin}/.well-known/oauth-protected-resource/mcp`);
      assert.equal(prMcp.status, 200);
      assert.deepEqual(await prMcp.json(), protectedResourceMetadata(TEST_APP_URL));

      const authServer = await fetch(`${origin}/.well-known/oauth-authorization-server`);
      assert.equal(authServer.status, 200);
      assert.equal(authServer.headers.get('access-control-allow-origin'), '*');
      assert.deepEqual(await authServer.json(), authorizationServerMetadata(TEST_APP_URL));

      const preflight = await fetch(`${origin}/oauth/token`, { method: 'OPTIONS' });
      assert.equal(preflight.status, 204);
      assert.equal(preflight.headers.get('access-control-allow-origin'), '*');
      assert.equal(preflight.headers.get('access-control-allow-methods'), 'GET, POST, OPTIONS');
      assert.equal(
        preflight.headers.get('access-control-allow-headers'),
        'Authorization, Content-Type, MCP-Protocol-Version, Mcp-Session-Id',
      );
    });
  });

  it('rejects missing PKCE, unsupported grants, and invalid grants on /oauth/token with no-store headers', async () => {
    process.env.MCP_ENABLED = 'true';

    const app = buildOAuthApp({
      onExchangeAuthorizationCode: async () => ({
        ok: false,
        error: 'invalid_grant',
        description: 'authorization code is invalid, expired, or already used',
      }),
      onExchangeRefreshToken: async () => ({
        ok: false,
        error: 'invalid_grant',
        description: 'refresh token has already been used or revoked',
      }),
    });

    await listening(app, async (origin) => {
      // Missing PKCE code_verifier (application/x-www-form-urlencoded)
      const missingPkceForm = await fetch(`${origin}/oauth/token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          grant_type: 'authorization_code',
          code: 'kn_code_test',
          client_id: 'https://client.example.com/meta.json',
          redirect_uri: 'http://127.0.0.1:4321/cb',
        }),
      });
      assert.equal(missingPkceForm.status, 400);
      assert.equal(missingPkceForm.headers.get('cache-control'), 'no-store');
      assert.equal(missingPkceForm.headers.get('pragma'), 'no-cache');
      const missingPkceFormBody = oauthErrorEnvelopeSchema.parse(await missingPkceForm.json());
      assert.equal(missingPkceFormBody.error, 'invalid_request');

      // Missing PKCE code_verifier (application/json)
      const missingPkceJson = await fetch(`${origin}/oauth/token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          grant_type: 'authorization_code',
          code: 'kn_code_test',
          client_id: 'https://client.example.com/meta.json',
          redirect_uri: 'http://127.0.0.1:4321/cb',
        }),
      });
      assert.equal(missingPkceJson.status, 400);
      assert.equal(oauthErrorEnvelopeSchema.parse(await missingPkceJson.json()).error, 'invalid_request');

      // Unsupported grant_type
      const unsupportedGrant = await fetch(`${origin}/oauth/token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ grant_type: 'client_credentials' }),
      });
      assert.equal(unsupportedGrant.status, 400);
      assert.equal(oauthErrorEnvelopeSchema.parse(await unsupportedGrant.json()).error, 'unsupported_grant_type');

      // Invalid authorization code grant
      const invalidCode = await fetch(`${origin}/oauth/token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          grant_type: 'authorization_code',
          code: 'kn_code_reused',
          client_id: 'https://client.example.com/meta.json',
          redirect_uri: 'http://127.0.0.1:4321/cb',
          code_verifier: 'a'.repeat(64),
        }),
      });
      assert.equal(invalidCode.status, 400);
      assert.equal(invalidCode.headers.get('cache-control'), 'no-store');
      assert.equal(oauthErrorEnvelopeSchema.parse(await invalidCode.json()).error, 'invalid_grant');

      // Invalid refresh token grant
      const invalidRefresh = await fetch(`${origin}/oauth/token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          grant_type: 'refresh_token',
          refresh_token: 'kn_rt_replayed',
          client_id: 'https://client.example.com/meta.json',
        }),
      });
      assert.equal(invalidRefresh.status, 400);
      assert.equal(oauthErrorEnvelopeSchema.parse(await invalidRefresh.json()).error, 'invalid_grant');
    });
  });

  it('returns 200 on successful token exchange, 201 on DCR registration, and 200 on /oauth/revoke', async () => {
    process.env.MCP_ENABLED = 'true';

    let revokedToken = '';
    const app = buildOAuthApp({
      onExchangeAuthorizationCode: async (input) => {
        assert.equal(input.expectedResource, 'https://kenning.altan.fyi/mcp');
        return {
          ok: true,
          token: {
            access_token: 'kn_at_sample_access',
            token_type: 'Bearer',
            expires_in: 3600,
            refresh_token: 'kn_rt_sample_refresh',
            scope: 'curriculum:read progress:read',
          },
        };
      },
      onRegisterDcrClient: async (body) => ({
        ok: true,
        client: {
          client_id: 'kn_cli_registered',
          client_id_issued_at: 1_700_000_000,
          client_name: body.client_name ?? 'CLI',
          redirect_uris: body.redirect_uris ?? [],
          grant_types: ['authorization_code', 'refresh_token'],
          response_types: ['code'],
          token_endpoint_auth_method: 'none',
        },
      }),
      onRevokeOAuthToken: async (input) => {
        revokedToken = input.token;
        return true;
      },
    });

    await listening(app, async (origin) => {
      const tokenRes = await fetch(`${origin}/oauth/token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          grant_type: 'authorization_code',
          code: 'kn_code_valid',
          client_id: 'kn_cli_registered',
          redirect_uri: 'http://127.0.0.1:4321/cb',
          code_verifier: 'v'.repeat(64),
        }),
      });
      assert.equal(tokenRes.status, 200);
      assert.equal(tokenRes.headers.get('cache-control'), 'no-store');
      assert.equal(tokenRes.headers.get('pragma'), 'no-cache');
      const tokenBody = tokenResponseSchema.parse(await tokenRes.json());
      assert.equal(tokenBody.access_token, 'kn_at_sample_access');

      const badDcr = await fetch(`${origin}/oauth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          client_name: 'Confidential App',
          redirect_uris: ['https://app.example.com/cb'],
          token_endpoint_auth_method: 'client_secret_basic',
        }),
      });
      assert.equal(badDcr.status, 400);
      assert.equal(oauthErrorEnvelopeSchema.parse(await badDcr.json()).error, 'invalid_client_metadata');

      const okDcr = await fetch(`${origin}/oauth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          client_name: 'Kenning CLI',
          redirect_uris: ['http://127.0.0.1:4321/cb'],
        }),
      });
      assert.equal(okDcr.status, 201);

      const revokeRes = await fetch(`${origin}/oauth/revoke`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ token: 'kn_rt_sample_refresh' }),
      });
      assert.equal(revokeRes.status, 200);
      assert.equal(revokedToken, 'kn_rt_sample_refresh');

      // Missing token still returns 200 per RFC 7009.
      const revokeEmpty = await fetch(`${origin}/oauth/revoke`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      assert.equal(revokeEmpty.status, 200);

      // Malformed JSON returns 400 invalid_request with no-store on /oauth/token.
      const badJson = await fetch(`${origin}/oauth/token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{not-valid-json',
      });
      assert.equal(badJson.status, 400);
      assert.equal(badJson.headers.get('cache-control'), 'no-store');
      assert.equal(oauthErrorEnvelopeSchema.parse(await badJson.json()).error, 'invalid_request');
    });
  });

  it('enforces the 10/hr per-IP rate limit on /oauth/register', async () => {
    process.env.MCP_ENABLED = 'true';

    await listening(buildOAuthApp(), async (origin) => {
      for (let i = 0; i < 10; i += 1) {
        const res = await fetch(`${origin}/oauth/register`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ client_name: '' }),
        });
        assert.equal(res.status, 400);
      }

      const limited = await fetch(`${origin}/oauth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ client_name: 'Eleventh' }),
      });
      assert.equal(limited.status, 429);
      assert.ok(Number(limited.headers.get('retry-after')) >= 1);
      assert.equal(oauthErrorEnvelopeSchema.parse(await limited.json()).error, 'rate_limit_exceeded');
    });
  });
});
