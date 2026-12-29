/**
 * `/oauth/authorize`, the OAuth 2.1 consent screen for Kenning's hosted MCP server.
 *
 * REDIRECT SAFETY FIRST. Client resolution (`resolveOAuthClient`) and exact
 * `redirect_uri` verification happen before anything else, in both `loader` and
 * `action`. An unknown client or mismatched redirect address NEVER triggers a
 * redirect; it renders a calm explanation in `AuthSheet` with HTTP 400.
 *
 * STRICT CSP `form-action`. The form submits as a full document POST
 * (`reloadDocument`) so the browser follows the 302 redirect back to the client
 * callback (HTTPS, loopback `http://127.0.0.1`, or a native app URI scheme).
 * `loader` attaches the single validated callback origin on
 * `EXTRA_FORM_ACTION_HEADER`, and `headers` forwards it so `entry.server.tsx`
 * adds only that origin to `form-action` for this response.
 */
import { useId, useState } from 'react';
import { Form, data, redirect, type MetaFunction } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Check, ShieldCheck } from 'lucide-react';

import type { Route } from './+types/oauth.authorize';
import { AuthNotice, AuthRowLink, AuthSheet } from '#app/components/account/auth-card';
import { Button } from '#app/components/ui/button';
import { CONFIG } from '#app/config';
import { documentTitle, metaLanguage } from '#app/i18n/meta-title';
import { SIGN_IN_PATH } from '#app/lib/auth/paths';
import { issueAuthorizationCode, resolveOAuthClient, type ResolvedOAuthClient } from '#app/lib/mcp/oauth.server';
import {
  formActionSourceForRedirect,
  isAllowedRedirectUri,
  matchesResource,
  mcpResourceUrl,
  parseOAuthScopeString,
  parseScopes,
  type McpScope,
} from '#app/lib/mcp/scopes';
import type { TitleHandle } from '#app/lib/route-title';
import { EXTRA_FORM_ACTION_HEADER } from '#app/lib/shell/policy';
import { resolveUser } from '#app/middleware/auth';
import { getRawDb } from '#drizzle/db';

const PKCE_CHALLENGE_PATTERN = /^[A-Za-z0-9_-]{43,128}$/;

export const handle = { titleKey: 'account.mcpAuthorizeTitle' } satisfies TitleHandle;

export const meta: MetaFunction = ({ matches }) => [
  { title: documentTitle(metaLanguage(matches), 'account.mcpAuthorizeTitle') },
];

export function headers({ loaderHeaders }: Route.HeadersArgs): HeadersInit {
  const out = new Headers({ 'Cache-Control': 'no-store' });
  const extraOrigin = loaderHeaders.get(EXTRA_FORM_ACTION_HEADER);
  if (extraOrigin !== null && extraOrigin.trim() !== '') {
    out.set(EXTRA_FORM_ACTION_HEADER, extraOrigin.trim());
  }
  return out;
}

type AuthorizeError = 'invalid-client' | 'invalid-redirect' | 'invalid-request' | 'invalid-resource' | 'invalid-scope';

type AuthorizeLoaderData =
  | { ok: false; error: AuthorizeError }
  | {
      ok: true;
      userEmail: string;
      client: ResolvedOAuthClient;
      clientHost: string | null;
      redirectUri: string;
      codeChallenge: string;
      state: string;
      resource: string;
      requestedScopes: McpScope[];
    };

type AuthorizeActionResult = { status: 'invalid-request' | 'no-scopes' };

const SCOPE_LABEL_KEYS = {
  'curriculum:read': 'account.mcpScopeCurriculumRead',
  'progress:read': 'account.mcpScopeProgressRead',
  'practice:write': 'account.mcpScopePracticeWrite',
  'courses:write': 'account.mcpScopeCoursesWrite',
} as const satisfies Record<McpScope, string>;

const SCOPE_DESC_KEYS = {
  'curriculum:read': 'account.mcpScopeCurriculumReadDesc',
  'progress:read': 'account.mcpScopeProgressReadDesc',
  'practice:write': 'account.mcpScopePracticeWriteDesc',
  'courses:write': 'account.mcpScopeCoursesWriteDesc',
} as const satisfies Record<McpScope, string>;

const ERROR_KEYS = {
  'invalid-client': 'account.mcpAuthorizeErrorClient',
  'invalid-redirect': 'account.mcpAuthorizeErrorRedirect',
  'invalid-request': 'account.mcpAuthorizeErrorRequest',
  'invalid-resource': 'account.mcpAuthorizeErrorResource',
  'invalid-scope': 'account.mcpAuthorizeErrorScope',
} as const satisfies Record<AuthorizeError, string>;

function badRequest(error: AuthorizeError) {
  return data({ ok: false, error } satisfies AuthorizeLoaderData, { status: 400 });
}

export async function loader({ request }: Route.LoaderArgs) {
  if (!CONFIG.mcp.enabled) throw new Response('Not Found', { status: 404 });

  const user = await resolveUser(request);
  const url = new URL(request.url);
  if (user === null) {
    throw redirect(`${SIGN_IN_PATH}?next=${encodeURIComponent(`${url.pathname}${url.search}`)}`);
  }

  const responseType = url.searchParams.get('response_type') ?? '';
  const clientId = (url.searchParams.get('client_id') ?? '').trim();
  const redirectUri = (url.searchParams.get('redirect_uri') ?? '').trim();
  const codeChallenge = (url.searchParams.get('code_challenge') ?? '').trim();
  const codeChallengeMethod = url.searchParams.get('code_challenge_method') ?? '';
  const scopeParam = url.searchParams.get('scope');
  const state = url.searchParams.get('state') ?? '';
  const resourceParam = url.searchParams.get('resource');

  if (clientId === '') return badRequest('invalid-client');

  const resolved = await resolveOAuthClient(getRawDb(), clientId);
  if (!resolved.ok) return badRequest('invalid-client');

  if (redirectUri === '' || !isAllowedRedirectUri(redirectUri) || !resolved.client.redirectUris.includes(redirectUri)) {
    return badRequest('invalid-redirect');
  }

  if (responseType !== 'code' || codeChallengeMethod !== 'S256' || !PKCE_CHALLENGE_PATTERN.test(codeChallenge)) {
    return badRequest('invalid-request');
  }

  const expectedResource = mcpResourceUrl(CONFIG.app.url);
  if (!matchesResource({ requested: resourceParam, expected: expectedResource })) {
    return badRequest('invalid-resource');
  }

  const parsedScopes = parseOAuthScopeString(scopeParam);
  if (!parsedScopes.ok) return badRequest('invalid-scope');

  const extraOrigin = formActionSourceForRedirect(redirectUri);
  const responseHeaders = new Headers();
  if (extraOrigin !== null) responseHeaders.set(EXTRA_FORM_ACTION_HEADER, extraOrigin);

  const clientHost = resolved.client.source === 'cimd' ? new URL(resolved.client.clientId).hostname : null;

  return data(
    {
      ok: true,
      userEmail: user.email,
      client: resolved.client,
      clientHost,
      redirectUri,
      codeChallenge,
      state,
      resource: expectedResource,
      requestedScopes: parsedScopes.scopes,
    } satisfies AuthorizeLoaderData,
    { headers: responseHeaders },
  );
}

export async function action({ request }: Route.ActionArgs) {
  if (!CONFIG.mcp.enabled) throw new Response('Not Found', { status: 404 });

  const user = await resolveUser(request);
  if (user === null) throw redirect(SIGN_IN_PATH);

  const form = await request.formData();
  const clientId = String(form.get('client_id') ?? '').trim();
  const redirectUri = String(form.get('redirect_uri') ?? '').trim();
  const codeChallenge = String(form.get('code_challenge') ?? '').trim();
  const codeChallengeMethod = String(form.get('code_challenge_method') ?? 'S256').trim();
  const resource = String(form.get('resource') ?? '').trim();
  const state = String(form.get('state') ?? '');
  const decision = String(form.get('decision') ?? '');

  if (clientId === '' || redirectUri === '') {
    return data({ status: 'invalid-request' } satisfies AuthorizeActionResult, { status: 400 });
  }

  const resolved = await resolveOAuthClient(getRawDb(), clientId);
  if (!resolved.ok) {
    return data({ status: 'invalid-request' } satisfies AuthorizeActionResult, { status: 400 });
  }

  if (!isAllowedRedirectUri(redirectUri) || !resolved.client.redirectUris.includes(redirectUri)) {
    return data({ status: 'invalid-request' } satisfies AuthorizeActionResult, { status: 400 });
  }

  const expectedResource = mcpResourceUrl(CONFIG.app.url);
  if (!matchesResource({ requested: resource, expected: expectedResource })) {
    return data({ status: 'invalid-request' } satisfies AuthorizeActionResult, { status: 400 });
  }

  if ((codeChallengeMethod !== '' && codeChallengeMethod !== 'S256') || !PKCE_CHALLENGE_PATTERN.test(codeChallenge)) {
    return data({ status: 'invalid-request' } satisfies AuthorizeActionResult, { status: 400 });
  }

  if (decision === 'deny') {
    const deniedUrl = new URL(redirectUri);
    deniedUrl.searchParams.set('error', 'access_denied');
    if (state !== '') deniedUrl.searchParams.set('state', state);
    throw redirect(deniedUrl.toString());
  }

  if (decision !== 'allow') {
    return data({ status: 'invalid-request' } satisfies AuthorizeActionResult, { status: 400 });
  }

  const submittedScopes = form
    .getAll('scope')
    .flatMap((entry) => String(entry).trim().split(/\s+/))
    .filter((entry) => entry !== '');
  const parsedScopes = parseScopes(submittedScopes);
  if (!parsedScopes.ok) {
    return data({ status: 'no-scopes' } satisfies AuthorizeActionResult, { status: 400 });
  }

  const code = await issueAuthorizationCode(getRawDb(), {
    userId: user.id,
    clientId: resolved.client.clientId,
    clientName: resolved.client.name,
    redirectUri,
    codeChallenge,
    resource: expectedResource,
    scopes: parsedScopes.scopes,
  });

  const targetUrl = new URL(redirectUri);
  targetUrl.searchParams.set('code', code);
  if (state !== '') targetUrl.searchParams.set('state', state);
  throw redirect(targetUrl.toString());
}

export default function OAuthAuthorizeRoute({ loaderData, actionData }: Route.ComponentProps) {
  const { t } = useTranslation();

  if (!loaderData.ok) {
    return (
      <AuthSheet
        title={t('account.mcpAuthorizeInvalidTitle')}
        description={t('account.mcpAuthorizeInvalidBody')}
        footer={<AuthRowLink to="/account" label={t('account.mcpBackToAccount')} />}
      >
        <AuthNotice>{t(ERROR_KEYS[loaderData.error])}</AuthNotice>
      </AuthSheet>
    );
  }

  return <AuthorizeConsentForm loaderData={loaderData} actionData={actionData} />;
}

type ValidAuthorizeLoaderData = Extract<AuthorizeLoaderData, { ok: true }>;

function AuthorizeConsentForm({
  loaderData,
  actionData,
}: {
  loaderData: ValidAuthorizeLoaderData;
  actionData: AuthorizeActionResult | undefined;
}) {
  const { t } = useTranslation();
  const [selectedScopes, setSelectedScopes] = useState<readonly McpScope[]>(loaderData.requestedScopes);

  const toggleScope = (scope: McpScope, checked: boolean): void => {
    setSelectedScopes((current) => {
      if (checked) return current.includes(scope) ? current : [...current, scope];
      return current.filter((item) => item !== scope);
    });
  };

  return (
    <AuthSheet
      title={t('account.mcpAuthorizeTitle')}
      description={t('account.mcpAuthorizeDescription', { client: loaderData.client.name })}
      footer={<AuthRowLink to="/account" label={t('account.mcpBackToAccount')} />}
    >
      <div className="flex flex-col gap-2 rounded-lg border bg-card p-4 shadow-xs">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-display text-base font-semibold text-foreground">{loaderData.client.name}</span>
          {loaderData.client.source === 'cimd' && loaderData.clientHost !== null && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-success-border bg-success-subtle px-2.5 py-0.5 text-xs font-medium text-success">
              <ShieldCheck className="size-3.5 shrink-0" aria-hidden="true" />
              <span>{t('account.mcpAuthorizeVerifiedHost', { host: loaderData.clientHost })}</span>
            </span>
          )}
        </div>
        <p className="text-xs text-muted-foreground">
          {t('account.mcpAuthorizeSignedInAs', { email: loaderData.userEmail })}
        </p>
      </div>

      <Form method="post" reloadDocument className="flex flex-col gap-5">
        <input type="hidden" name="client_id" value={loaderData.client.clientId} />
        <input type="hidden" name="redirect_uri" value={loaderData.redirectUri} />
        <input type="hidden" name="code_challenge" value={loaderData.codeChallenge} />
        <input type="hidden" name="code_challenge_method" value="S256" />
        <input type="hidden" name="resource" value={loaderData.resource} />
        <input type="hidden" name="state" value={loaderData.state} />

        <fieldset className="flex flex-col gap-2.5">
          <legend className="mb-2 text-sm font-semibold text-foreground">{t('account.mcpAuthorizeScopesLegend')}</legend>
          {loaderData.requestedScopes.map((scope) => (
            <ScopeCheckbox
              key={scope}
              scope={scope}
              label={t(SCOPE_LABEL_KEYS[scope])}
              description={t(SCOPE_DESC_KEYS[scope])}
              isChecked={selectedScopes.includes(scope)}
              onToggle={toggleScope}
            />
          ))}
        </fieldset>

        {(selectedScopes.length === 0 || actionData?.status === 'no-scopes') && (
          <AuthNotice>{t('account.mcpAuthorizeSelectAtLeastOne')}</AuthNotice>
        )}
        {actionData?.status === 'invalid-request' && <AuthNotice>{t('account.mcpAuthorizeErrorRequest')}</AuthNotice>}

        <div className="flex flex-col gap-2.5 sm:flex-row">
          <Button
            type="submit"
            name="decision"
            value="allow"
            disabled={selectedScopes.length === 0}
            className="min-h-11 w-full border border-border-strong shadow-xs sm:flex-1"
          >
            {t('account.mcpAuthorizeAllow')}
          </Button>
          <Button type="submit" name="decision" value="deny" variant="outline" className="min-h-11 w-full sm:flex-1">
            {t('account.mcpAuthorizeDeny')}
          </Button>
        </div>

        <p className="text-xs text-muted-foreground">{t('account.mcpAuthorizeRevokeHint')}</p>
      </Form>
    </AuthSheet>
  );
}

function ScopeCheckbox({
  scope,
  label,
  description,
  isChecked,
  onToggle,
}: {
  scope: McpScope;
  label: string;
  description: string;
  isChecked: boolean;
  onToggle: (scope: McpScope, checked: boolean) => void;
}) {
  const hintId = useId();
  return (
    <div className="rounded-lg border bg-card p-3.5 shadow-xs">
      <label className="relative flex min-h-11 cursor-pointer items-start gap-3">
        <input
          type="checkbox"
          name="scope"
          value={scope}
          checked={isChecked}
          onChange={(event) => onToggle(scope, event.target.checked)}
          aria-describedby={hintId}
          className="peer mt-0.5 size-5 shrink-0 appearance-none rounded-sm border border-brand-ink bg-background outline-offset-2"
        />
        <Check
          aria-hidden="true"
          className="pointer-events-none invisible absolute top-1 left-0.5 size-4 peer-checked:visible"
        />
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-medium text-foreground">{label}</span>
          <span id={hintId} className="mt-0.5 block text-xs text-muted-foreground">
            {description}
          </span>
        </span>
      </label>
    </div>
  );
}
