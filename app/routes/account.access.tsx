/**
 * `/account/access`: manage hosted MCP endpoints, Personal Access Tokens,
 * connected OAuth 2.1 apps, and metadata-only MCP tool activity.
 *
 * FEATURE-GATED AND SESSION-GATED INLINE. Returns 404 when `MCP_ENABLED` is
 * off, and redirects signed-out callers to `/sign-in?next=/account/access`.
 * Raw PAT secrets are returned once in the `create-pat` action response and
 * never stored or displayed again.
 */
import { useId, useState } from 'react';
import { Form, redirect, useNavigation, type MetaFunction } from 'react-router';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, Ban, Check, KeyRound, ShieldCheck, TriangleAlert, XCircle } from 'lucide-react';
import { toast } from 'sonner';

import type { Route } from './+types/account.access';
import { AUTH_BUTTON_CLASSES, AuthNotice } from '#app/components/account/auth-card';
import { ConfirmAction } from '#app/components/confirm-action';
import { CopyTextButton } from '#app/components/copy-text-button';
import { Link } from '#app/components/link';
import { NeedsConnectionBoundary } from '#app/components/needs-connection-boundary';
import { Button } from '#app/components/ui/button';
import { Input } from '#app/components/ui/input';
import { Label } from '#app/components/ui/label';
import { CONFIG } from '#app/config';
import { documentTitle, metaLanguage } from '#app/i18n/meta-title';
import { requestT } from '#app/i18n/request-t';
import { SIGN_IN_PATH } from '#app/lib/auth/paths';
import {
  MCP_PUBLIC_HTTP_PATH,
  canonicalOrigin,
  mcpResourceUrl,
  parseScopes,
  type McpScope,
} from '#app/lib/mcp/scopes';
import { createPat, listUserAccess, revokeOAuthFamily, revokePat } from '#app/lib/mcp/tokens.server';
import type { TitleHandle } from '#app/lib/route-title';
import { resolveUser } from '#app/middleware/auth';
import { getRawDb } from '#drizzle/db';
import type { McpAuditOutcome } from '#drizzle/schema';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PAT_LABEL_MAX_LENGTH = 80;

const CLIENT_MCP_SCOPES: readonly McpScope[] = [
  'curriculum:read',
  'progress:read',
  'practice:write',
  'courses:write',
];

type ExpiryOption = '30' | '90' | '365' | 'never';
const EXPIRY_OPTIONS: readonly ExpiryOption[] = ['30', '90', '365', 'never'];

const EXPIRY_DAYS = {
  '30': 30,
  '90': 90,
  '365': 365,
  never: null,
} as const satisfies Record<ExpiryOption, number | null>;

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

const EXPIRY_LABEL_KEYS = {
  '30': 'account.mcpExpiry30',
  '90': 'account.mcpExpiry90',
  '365': 'account.mcpExpiry365',
  never: 'account.mcpExpiryNever',
} as const satisfies Record<ExpiryOption, string>;

const OUTCOME_LABEL_KEYS = {
  ok: 'account.mcpOutcomeOk',
  denied: 'account.mcpOutcomeDenied',
  error: 'account.mcpOutcomeError',
} as const satisfies Record<McpAuditOutcome, string>;

export const handle = { titleKey: 'account.mcpAccessTitle' } satisfies TitleHandle;

export const meta: MetaFunction = ({ matches }) => [
  { title: documentTitle(metaLanguage(matches), 'account.mcpAccessTitle') },
];

export function headers(): HeadersInit {
  return { 'Cache-Control': 'no-store' };
}

interface SerializedPat {
  id: string;
  label: string;
  prefix: string;
  scopes: string[];
  expiresAt: string | null;
  lastUsedAt: string | null;
  revokedAt: string | null;
  createdAt: string;
  isExpired: boolean;
}

interface SerializedOAuthApp {
  familyId: string;
  clientId: string;
  clientName: string;
  scopes: string[];
  createdAt: string;
  expiresAt: string;
}

interface SerializedAuditLog {
  id: string;
  toolName: string;
  outcome: McpAuditOutcome;
  createdAt: string;
}

interface AccountAccessLoaderData {
  email: string;
  mcpUrl: string;
  publicMcpUrl: string;
  access: {
    pats: SerializedPat[];
    oauthApps: SerializedOAuthApp[];
    auditLogs: SerializedAuditLog[];
  };
}

type AccountAccessActionResult =
  | { status: 'created'; rawToken: string; label: string }
  | { status: 'revoked'; success: true }
  | { status: 'disconnected'; success: true }
  | { status: 'invalid-label' | 'invalid-scopes' | 'invalid-expiry' }
  | { status: 'invalid-request'; success: false; error: string };

function isExpiryOption(value: string): value is ExpiryOption {
  return value === '30' || value === '90' || value === '365' || value === 'never';
}

export async function loader({ request }: Route.LoaderArgs): Promise<AccountAccessLoaderData> {
  if (!CONFIG.mcp.enabled) throw new Response('Not Found', { status: 404 });

  const user = await resolveUser(request);
  if (user === null) throw redirect(`${SIGN_IN_PATH}?next=/account/access`);

  const now = new Date();
  const access = await listUserAccess(getRawDb(), user.id, now);

  return {
    email: user.email,
    mcpUrl: mcpResourceUrl(CONFIG.app.url),
    publicMcpUrl: `${canonicalOrigin(CONFIG.app.url)}${MCP_PUBLIC_HTTP_PATH}`,
    access: {
      pats: access.pats.map((pat) => ({
        id: pat.id,
        label: pat.label,
        prefix: pat.prefix,
        scopes: pat.scopes,
        expiresAt: pat.expiresAt?.toISOString() ?? null,
        lastUsedAt: pat.lastUsedAt?.toISOString() ?? null,
        revokedAt: pat.revokedAt?.toISOString() ?? null,
        createdAt: pat.createdAt.toISOString(),
        isExpired: pat.expiresAt !== null && pat.expiresAt <= now,
      })),
      oauthApps: access.oauthApps.map((app) => ({
        familyId: app.familyId,
        clientId: app.clientId,
        clientName: app.clientName,
        scopes: app.scopes,
        createdAt: app.createdAt.toISOString(),
        expiresAt: app.expiresAt.toISOString(),
      })),
      auditLogs: access.auditLogs.map((entry) => ({
        id: entry.id,
        toolName: entry.toolName,
        outcome: entry.outcome,
        createdAt: entry.createdAt.toISOString(),
      })),
    },
  };
}

export async function action({ request }: Route.ActionArgs): Promise<AccountAccessActionResult> {
  if (!CONFIG.mcp.enabled) throw new Response('Not Found', { status: 404 });

  const user = await resolveUser(request);
  if (user === null) throw redirect(SIGN_IN_PATH);

  const form = await request.formData();
  const intent = String(form.get('intent') ?? '');

  if (intent === 'create-pat') {
    const label = String(form.get('label') ?? '').trim();
    if (label.length === 0 || label.length > PAT_LABEL_MAX_LENGTH) {
      return { status: 'invalid-label' };
    }

    const rawScopes = form
      .getAll('scope')
      .flatMap((entry) => String(entry).trim().split(/\s+/))
      .filter((entry) => entry !== '');
    const parsedScopes = parseScopes(rawScopes);
    if (!parsedScopes.ok) {
      return { status: 'invalid-scopes' };
    }

    const rawExpiry = String(form.get('expires') ?? '90');
    if (!isExpiryOption(rawExpiry)) {
      return { status: 'invalid-expiry' };
    }

    const created = await createPat(getRawDb(), {
      userId: user.id,
      label,
      scopes: parsedScopes.scopes,
      resource: mcpResourceUrl(CONFIG.app.url),
      expiresInDays: EXPIRY_DAYS[rawExpiry],
    });
    return { status: 'created', rawToken: created.rawToken, label: created.record.label };
  }

  if (intent === 'revoke-pat') {
    const tokenId = String(form.get('tokenId') ?? '').trim();
    if (!UUID_PATTERN.test(tokenId)) {
      return { status: 'invalid-request', success: false, error: requestT(request)('account.mcpActionFailed') };
    }
    await revokePat(getRawDb(), { userId: user.id, tokenId });
    return { status: 'revoked', success: true };
  }

  if (intent === 'revoke-oauth') {
    const familyId = String(form.get('familyId') ?? '').trim();
    if (!UUID_PATTERN.test(familyId)) {
      return { status: 'invalid-request', success: false, error: requestT(request)('account.mcpActionFailed') };
    }
    await revokeOAuthFamily(getRawDb(), { userId: user.id, familyId });
    return { status: 'disconnected', success: true };
  }

  return { status: 'invalid-request', success: false, error: requestT(request)('account.mcpActionFailed') };
}

function formatUtcDate(iso: string, language: string): string {
  return new Intl.DateTimeFormat(language === 'en' ? 'en-GB' : language, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(iso));
}

function formatUtcDateTime(iso: string, language: string): string {
  return new Intl.DateTimeFormat(language === 'en' ? 'en-GB' : language, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'UTC',
  }).format(new Date(iso));
}

export default function AccountAccessRoute({ loaderData, actionData }: Route.ComponentProps) {
  const { t, i18n } = useTranslation();
  const navigation = useNavigation();
  const isCreatingPat = navigation.state !== 'idle' && navigation.formData?.get('intent') === 'create-pat';

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          to="/account"
          className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-4 shrink-0" aria-hidden="true" />
          <span>{t('account.mcpBackToAccount')}</span>
        </Link>
        <p className="text-xs text-muted-foreground">{loaderData.email}</p>
      </div>

      {/* Section 1: Server endpoints */}
      <section className="rounded-xl border bg-card p-5 shadow-sm">
        <h2 className="font-display text-lg font-semibold tracking-tight">{t('account.mcpEndpointsTitle')}</h2>
        <p className="mt-1.5 text-sm text-muted-foreground">{t('account.mcpEndpointsBody')}</p>
        <div className="mt-4 flex flex-col gap-3">
          <EndpointRow label={t('account.mcpEndpointAuthLabel')} url={loaderData.mcpUrl} />
          <EndpointRow label={t('account.mcpEndpointPublicLabel')} url={loaderData.publicMcpUrl} />
        </div>
      </section>

      {/* Section 2: Newly created token (shown once) */}
      {actionData?.status === 'created' && (
        <section
          aria-live="polite"
          className="rounded-xl border border-success-border bg-success-subtle p-5 shadow-sm"
        >
          <div className="flex items-start gap-2.5">
            <KeyRound className="mt-0.5 size-5 shrink-0 text-success" aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <h2 className="font-display text-lg font-semibold tracking-tight text-foreground">
                {t('account.mcpTokenCreatedTitle', { label: actionData.label })}
              </h2>
              <p className="mt-1.5 flex items-start gap-2 text-sm text-foreground">
                <TriangleAlert className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden="true" />
                <span>{t('account.mcpTokenCreatedOnceWarning')}</span>
              </p>
            </div>
          </div>
          <div className="mt-4 flex flex-col gap-3 rounded-lg border bg-card p-3.5 sm:flex-row sm:items-center">
            <code className="min-w-0 flex-1 break-all font-mono text-xs text-foreground select-all sm:text-sm">
              {actionData.rawToken}
            </code>
            <CopyTextButton
              text={actionData.rawToken}
              label={t('account.mcpCopyToken')}
              copiedLabel={t('rooms.copied')}
              successMessage={t('rooms.copiedToast')}
              errorMessage={t('rooms.copyFailed')}
              variant="outline"
            >
              {t('account.mcpCopyToken')}
            </CopyTextButton>
          </div>
        </section>
      )}

      {/* Section 3: Mint Personal Access Token */}
      <CreatePatSection isPending={isCreatingPat} actionData={actionData} />

      {/* Section 4: Personal Access Tokens */}
      <section className="rounded-xl border bg-card p-5 shadow-sm">
        <h2 className="font-display text-lg font-semibold tracking-tight">{t('account.mcpPatsTitle')}</h2>
        <p className="mt-1.5 text-sm text-muted-foreground">{t('account.mcpPatsBody')}</p>

        {loaderData.access.pats.length === 0 ?
          <p className="mt-4 text-sm text-muted-foreground">{t('account.mcpPatsEmpty')}</p>
        : <ul className="mt-4 divide-y divide-border">
            {loaderData.access.pats.map((pat) => (
              <PatRow key={pat.id} pat={pat} language={i18n.language} />
            ))}
          </ul>
        }
      </section>

      {/* Section 5: Connected OAuth Apps */}
      <section className="rounded-xl border bg-card p-5 shadow-sm">
        <h2 className="font-display text-lg font-semibold tracking-tight">{t('account.mcpOAuthAppsTitle')}</h2>
        <p className="mt-1.5 text-sm text-muted-foreground">{t('account.mcpOAuthAppsBody')}</p>

        {loaderData.access.oauthApps.length === 0 ?
          <p className="mt-4 text-sm text-muted-foreground">{t('account.mcpOAuthAppsEmpty')}</p>
        : <ul className="mt-4 divide-y divide-border">
            {loaderData.access.oauthApps.map((app) => (
              <OAuthAppRow key={app.familyId} app={app} language={i18n.language} />
            ))}
          </ul>
        }
      </section>

      {/* Section 6: Recent MCP activity */}
      <section className="rounded-xl border bg-card p-5 shadow-sm">
        <h2 className="font-display text-lg font-semibold tracking-tight">{t('account.mcpActivityTitle')}</h2>
        <p className="mt-1.5 text-sm text-muted-foreground">{t('account.mcpActivityBody')}</p>

        {loaderData.access.auditLogs.length === 0 ?
          <p className="mt-4 text-sm text-muted-foreground">{t('account.mcpActivityEmpty')}</p>
        : <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b text-xs text-muted-foreground">
                  <th className="py-2 pr-4 font-medium">{t('account.mcpActivityColTool')}</th>
                  <th className="py-2 pr-4 font-medium">{t('account.mcpActivityColOutcome')}</th>
                  <th className="py-2 font-medium">{t('account.mcpActivityColTime')}</th>
                </tr>
              </thead>
              <tbody>
                {loaderData.access.auditLogs.map((entry) => (
                  <tr key={entry.id} className="border-b last:border-b-0">
                    <td className="py-2.5 pr-4 font-mono text-xs text-foreground">{entry.toolName}</td>
                    <td className="py-2.5 pr-4">
                      <OutcomeBadge outcome={entry.outcome} />
                    </td>
                    <td className="py-2.5 text-xs whitespace-nowrap text-muted-foreground tabular-nums">
                      {formatUtcDateTime(entry.createdAt, i18n.language)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        }
      </section>
    </div>
  );
}

function EndpointRow({ label, url }: { label: string; url: string }) {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col gap-2 rounded-lg border bg-surface-subtle p-3.5 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0 flex-1">
        <p className="text-xs font-medium text-muted-foreground">{label}</p>
        <code className="mt-0.5 block break-all font-mono text-xs text-foreground sm:text-sm">{url}</code>
      </div>
      <CopyTextButton
        text={url}
        label={t('rooms.copy', { text: label })}
        copiedLabel={t('rooms.copied')}
        successMessage={t('rooms.copiedToast')}
        errorMessage={t('rooms.copyFailed')}
        variant="outline"
      >
        {t('account.mcpCopy')}
      </CopyTextButton>
    </div>
  );
}

function CreatePatSection({
  isPending,
  actionData,
}: {
  isPending: boolean;
  actionData: AccountAccessActionResult | undefined;
}) {
  const { t } = useTranslation();
  const [selectedScopes, setSelectedScopes] = useState<readonly McpScope[]>(CLIENT_MCP_SCOPES);
  const [expires, setExpires] = useState<ExpiryOption>('90');

  const toggleScope = (scope: McpScope, checked: boolean): void => {
    setSelectedScopes((current) => {
      if (checked) return current.includes(scope) ? current : [...current, scope];
      return current.filter((item) => item !== scope);
    });
  };

  return (
    <section className="rounded-xl border bg-card p-5 shadow-sm">
      <h2 className="font-display text-lg font-semibold tracking-tight">{t('account.mcpCreateTokenTitle')}</h2>
      <p className="mt-1.5 text-sm text-muted-foreground">{t('account.mcpCreateTokenBody')}</p>

      <Form method="post" className="mt-4 flex flex-col gap-5">
        <input type="hidden" name="intent" value="create-pat" />

        <div className="flex flex-col gap-2">
          <Label htmlFor="pat-label">{t('account.mcpTokenLabelField')}</Label>
          <Input
            id="pat-label"
            name="label"
            type="text"
            required
            maxLength={PAT_LABEL_MAX_LENGTH}
            placeholder={t('account.mcpTokenLabelPlaceholder')}
            className="min-h-11 bg-background"
          />
        </div>

        <fieldset className="flex flex-col gap-2.5">
          <legend className="mb-2 text-sm font-medium text-foreground">{t('account.mcpScopesFieldLabel')}</legend>
          <div className="grid gap-2.5 sm:grid-cols-2">
            {CLIENT_MCP_SCOPES.map((scope) => (
              <PatScopeCheckbox
                key={scope}
                scope={scope}
                label={t(SCOPE_LABEL_KEYS[scope])}
                description={t(SCOPE_DESC_KEYS[scope])}
                isChecked={selectedScopes.includes(scope)}
                onToggle={toggleScope}
              />
            ))}
          </div>
        </fieldset>

        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 text-sm font-medium text-foreground">{t('account.mcpExpiryFieldLabel')}</legend>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {EXPIRY_OPTIONS.map((option) => (
              <label
                key={option}
                className="flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border bg-surface-subtle px-3 py-2 text-sm"
              >
                <input
                  type="radio"
                  name="expires"
                  value={option}
                  checked={expires === option}
                  onChange={() => setExpires(option)}
                  className="size-4 accent-primary"
                />
                <span>{t(EXPIRY_LABEL_KEYS[option])}</span>
              </label>
            ))}
          </div>
        </fieldset>

        {actionData?.status === 'invalid-label' && <AuthNotice>{t('account.mcpInvalidLabel')}</AuthNotice>}
        {actionData?.status === 'invalid-scopes' && <AuthNotice>{t('account.mcpInvalidScopes')}</AuthNotice>}
        {actionData?.status === 'invalid-expiry' && <AuthNotice>{t('account.mcpInvalidExpiry')}</AuthNotice>}

        <Button
          type="submit"
          pending={isPending}
          disabled={selectedScopes.length === 0}
          className={AUTH_BUTTON_CLASSES}
        >
          {isPending ? t('account.mcpCreatingToken') : t('account.mcpCreateTokenSubmit')}
        </Button>
      </Form>
    </section>
  );
}

function PatScopeCheckbox({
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
    <div className="rounded-lg border bg-surface-subtle p-3">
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

function PatRow({ pat, language }: { pat: SerializedPat; language: string }) {
  const { t } = useTranslation();
  const isRevoked = pat.revokedAt !== null;
  const isActive = !isRevoked && !pat.isExpired;

  return (
    <li className="flex flex-col gap-3 py-4 first:pt-2 last:pb-0 sm:flex-row sm:items-start sm:justify-between">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-medium text-foreground">{pat.label}</span>
          {isActive && (
            <span className="inline-flex items-center gap-1 rounded-full border border-success-border bg-success-subtle px-2 py-0.5 text-xs font-medium text-success">
              <Check className="size-3 shrink-0" aria-hidden="true" />
              <span>{t('account.mcpStatusActive')}</span>
            </span>
          )}
          {isRevoked && (
            <span className="inline-flex items-center gap-1 rounded-full border border-dashed border-miss-border bg-miss-subtle px-2 py-0.5 text-xs font-medium text-miss">
              <XCircle className="size-3 shrink-0" aria-hidden="true" />
              <span>{t('account.mcpStatusRevoked')}</span>
            </span>
          )}
          {!isRevoked && pat.isExpired && (
            <span className="inline-flex items-center gap-1 rounded-full border border-dashed border-miss-border bg-miss-subtle px-2 py-0.5 text-xs font-medium text-miss">
              <XCircle className="size-3 shrink-0" aria-hidden="true" />
              <span>{t('account.mcpStatusExpired')}</span>
            </span>
          )}
        </div>

        <p className="mt-1 font-mono text-xs text-muted-foreground">{pat.prefix}...</p>

        <div className="mt-2 flex flex-wrap gap-1.5">
          {pat.scopes.map((scope) => (
            <span
              key={scope}
              className="rounded-full border bg-surface-subtle px-2 py-0.5 font-mono text-xs text-foreground"
            >
              {scope}
            </span>
          ))}
        </div>

        <p className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground tabular-nums">
          <span>
            {pat.lastUsedAt === null ?
              t('account.mcpNeverUsed')
            : t('account.mcpLastUsed', { date: formatUtcDate(pat.lastUsedAt, language) })}
          </span>
          {pat.revokedAt !== null ?
            <span>{t('account.mcpRevokedOn', { date: formatUtcDate(pat.revokedAt, language) })}</span>
          : pat.expiresAt !== null ?
            <span>{t('account.mcpExpiresOn', { date: formatUtcDate(pat.expiresAt, language) })}</span>
          : <span>{t('account.mcpNoExpiry')}</span>}
        </p>
      </div>

      {!isRevoked && (
        <ConfirmAction
          trigger={
            <Button type="button" variant="outline" size="sm" className="min-h-11 shrink-0 sm:min-h-9">
              {t('account.mcpRevoke')}
            </Button>
          }
          title={t('account.mcpRevokePatTitle')}
          description={t('account.mcpRevokePatBody', { label: pat.label })}
          formData={{ intent: 'revoke-pat', tokenId: pat.id }}
          confirmText={t('account.mcpRevokeConfirm')}
          confirmPendingText={t('account.mcpRevoking')}
          confirmVariant="destructive"
          cancelText={t('common.cancel')}
          onSuccess={() => toast.success(t('account.mcpPatRevokedToast'))}
        />
      )}
    </li>
  );
}

function OAuthAppRow({ app, language }: { app: SerializedOAuthApp; language: string }) {
  const { t } = useTranslation();

  return (
    <li className="flex flex-col gap-3 py-4 first:pt-2 last:pb-0 sm:flex-row sm:items-start sm:justify-between">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <ShieldCheck className="size-4 shrink-0 text-target" aria-hidden="true" />
          <span className="font-medium text-foreground">{app.clientName}</span>
        </div>
        <p className="mt-1 break-all font-mono text-xs text-muted-foreground">{app.clientId}</p>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {app.scopes.map((scope) => (
            <span
              key={scope}
              className="rounded-full border bg-surface-subtle px-2 py-0.5 font-mono text-xs text-foreground"
            >
              {scope}
            </span>
          ))}
        </div>
        <p className="mt-2 text-xs text-muted-foreground tabular-nums">
          {t('account.mcpConnectedOn', { date: formatUtcDate(app.createdAt, language) })}
        </p>
      </div>

      <ConfirmAction
        trigger={
          <Button type="button" variant="outline" size="sm" className="min-h-11 shrink-0 sm:min-h-9">
            {t('account.mcpDisconnect')}
          </Button>
        }
        title={t('account.mcpDisconnectTitle', { client: app.clientName })}
        description={t('account.mcpDisconnectBody', { client: app.clientName })}
        formData={{ intent: 'revoke-oauth', familyId: app.familyId }}
        confirmText={t('account.mcpDisconnectConfirm')}
        confirmPendingText={t('account.mcpDisconnecting')}
        confirmVariant="destructive"
        cancelText={t('common.cancel')}
        onSuccess={() => toast.success(t('account.mcpOAuthDisconnectedToast'))}
      />
    </li>
  );
}

function OutcomeBadge({ outcome }: { outcome: McpAuditOutcome }) {
  const { t } = useTranslation();

  if (outcome === 'ok') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-success-border bg-success-subtle px-2 py-0.5 text-xs font-medium text-success">
        <Check className="size-3 shrink-0" aria-hidden="true" />
        <span>{t(OUTCOME_LABEL_KEYS[outcome])}</span>
      </span>
    );
  }

  if (outcome === 'denied') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-dashed border-miss-border bg-miss-subtle px-2 py-0.5 text-xs font-medium text-miss">
        <Ban className="size-3 shrink-0" aria-hidden="true" />
        <span>{t(OUTCOME_LABEL_KEYS[outcome])}</span>
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-dashed border-border-strong bg-surface-subtle px-2 py-0.5 text-xs font-medium text-warning">
      <TriangleAlert className="size-3 shrink-0" aria-hidden="true" />
      <span>{t(OUTCOME_LABEL_KEYS[outcome])}</span>
    </span>
  );
}

/**
 * Offline, this screen's loader cannot reach the server, and the default boundary
 * would replace the whole app with a crash page. The shared boundary draws one
 * calm card inside the shell instead, and rethrows every other error.
 */
export function ErrorBoundary() {
  return <NeedsConnectionBoundary />;
}
