/**
 * Hosted Cloud MCP tokens, OAuth grant lifecycle, bearer resolution, audit logging,
 * and retention pruning.
 *
 * Every opaque credential is generated from 32 random bytes (base64url) with a
 * prefix from `MCP_TOKEN_PREFIXES` and stored strictly as a SHA-256 hex digest.
 * Public projections omit `tokenHash` so verification material never leaves this module.
 */
import { randomBytes } from 'node:crypto';

import { and, desc, eq, gt, isNotNull, isNull, lt, or } from 'drizzle-orm';

import { createComponentLogger } from '#app/lib/logger';
import {
  MCP_TOKEN_PREFIXES,
  matchesResource,
  mcpDeviceId,
  parseScopes,
  sha256Hex,
  type McpScope,
} from '#app/lib/mcp/scopes';
import type { Database } from '#drizzle/database';
import {
  mcpAuditLogs,
  mcpTokens,
  oauthClients,
  oauthCodes,
  oauthRefreshTokens,
  users,
  type McpAuditOutcome,
  type McpTokenKind,
  type SelectMcpAuditLog,
  type SelectMcpToken,
} from '#drizzle/schema';

const log = createComponentLogger('McpTokens');

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

const LAST_USED_THROTTLE_MS = 5 * MINUTE_MS;
const PAT_LABEL_MIN_LENGTH = 1;
const PAT_LABEL_MAX_LENGTH = 80;
const VISIBLE_RANDOM_CHARS = 8;
const AUDIT_LOG_LIST_LIMIT = 50;
const AUDIT_TOOL_NAME_MAX_LENGTH = 120;

const CODE_RETENTION_MS = HOUR_MS;
const TOKEN_RETENTION_MS = 7 * DAY_MS;
const CLIENT_RETENTION_MS = 30 * DAY_MS;
const AUDIT_RETENTION_MS = 30 * DAY_MS;

export type McpTokenPrefix = (typeof MCP_TOKEN_PREFIXES)[keyof typeof MCP_TOKEN_PREFIXES];

export interface GeneratedMcpToken {
  rawToken: string;
  prefix: string;
  tokenHash: string;
}

/** Public projection of `mcp_tokens`; `tokenHash` never leaves this module. */
export type SelectMcpTokenPublic = Omit<SelectMcpToken, 'tokenHash'>;

const mcpTokenPublicColumns = {
  id: mcpTokens.id,
  userId: mcpTokens.userId,
  kind: mcpTokens.kind,
  clientId: mcpTokens.clientId,
  label: mcpTokens.label,
  prefix: mcpTokens.prefix,
  resource: mcpTokens.resource,
  scopes: mcpTokens.scopes,
  expiresAt: mcpTokens.expiresAt,
  lastUsedAt: mcpTokens.lastUsedAt,
  revokedAt: mcpTokens.revokedAt,
  createdAt: mcpTokens.createdAt,
} as const;

export interface CreatePatInput {
  userId: number;
  label: string;
  scopes: readonly string[];
  resource: string;
  expiresInDays?: number | null;
  now?: Date;
}

export interface CreatedPat {
  rawToken: string;
  record: SelectMcpTokenPublic;
}

export interface OAuthAppGrantSummary {
  familyId: string;
  clientId: string;
  clientName: string;
  scopes: string[];
  createdAt: Date;
  expiresAt: Date;
}

export interface UserAccessOverview {
  pats: SelectMcpTokenPublic[];
  oauthApps: OAuthAppGrantSummary[];
  auditLogs: SelectMcpAuditLog[];
}

export interface ResolvedBearerToken {
  tokenId: string;
  userId: number;
  kind: McpTokenKind;
  clientId: string | null;
  label: string;
  prefix: string;
  deviceId: string;
  scopes: McpScope[];
  resource: string;
}

export interface AppendAuditLogInput {
  userId: number;
  tokenId: string | null;
  toolName: string;
  outcome: McpAuditOutcome;
}

/** Generates a 32-byte CSPRNG bearer credential, its visible prefix, and its SHA-256 digest. */
export function generateMcpToken(tokenPrefix: McpTokenPrefix): GeneratedMcpToken {
  const randomPart = randomBytes(32).toString('base64url');
  const rawToken = `${tokenPrefix}${randomPart}`;
  const prefix = `${tokenPrefix}${randomPart.slice(0, VISIBLE_RANDOM_CHARS)}`;
  const tokenHash = sha256Hex(rawToken);
  return { rawToken, prefix, tokenHash };
}

/** Mints a Personal Access Token (`kn_pat_`) after validating label, scopes, and optional expiry. */
export async function createPat(db: Database, input: CreatePatInput): Promise<CreatedPat> {
  const label = input.label.trim();
  if (label.length < PAT_LABEL_MIN_LENGTH || label.length > PAT_LABEL_MAX_LENGTH) {
    throw new Error(`PAT label must be between ${PAT_LABEL_MIN_LENGTH} and ${PAT_LABEL_MAX_LENGTH} characters`);
  }

  const parsedScopes = parseScopes(input.scopes);
  if (!parsedScopes.ok) {
    throw new Error(`Invalid PAT scopes: ${parsedScopes.error}`);
  }

  const resource = input.resource.trim().replace(/\/+$/, '');
  if (resource === '') {
    throw new Error('PAT resource must not be empty');
  }

  const at = input.now ?? new Date();
  let expiresAt: Date | null = null;
  if (input.expiresInDays !== undefined && input.expiresInDays !== null) {
    if (!Number.isFinite(input.expiresInDays) || input.expiresInDays <= 0) {
      throw new Error('PAT expiresInDays must be a positive number');
    }
    expiresAt = new Date(at.getTime() + input.expiresInDays * DAY_MS);
  }

  const generated = generateMcpToken(MCP_TOKEN_PREFIXES.pat);
  const [record] = await db
    .insert(mcpTokens)
    .values({
      userId: input.userId,
      kind: 'pat',
      clientId: null,
      label,
      prefix: generated.prefix,
      tokenHash: generated.tokenHash,
      resource,
      scopes: parsedScopes.scopes,
      expiresAt,
      createdAt: at,
    })
    .returning(mcpTokenPublicColumns);

  if (record === undefined) {
    throw new Error('Failed to insert Personal Access Token');
  }

  return { rawToken: generated.rawToken, record };
}

/** Lists a user's PATs (active and revoked), active OAuth refresh-token families, and latest 50 audit logs. */
export async function listUserAccess(
  db: Database,
  userId: number,
  now: Date = new Date(),
): Promise<UserAccessOverview> {
  const [pats, refreshRows, auditLogs] = await Promise.all([
    db
      .select(mcpTokenPublicColumns)
      .from(mcpTokens)
      .where(and(eq(mcpTokens.userId, userId), eq(mcpTokens.kind, 'pat')))
      .orderBy(desc(mcpTokens.createdAt)),
    db
      .select({
        familyId: oauthRefreshTokens.familyId,
        clientId: oauthRefreshTokens.clientId,
        clientName: oauthRefreshTokens.clientName,
        scopes: oauthRefreshTokens.scopes,
        createdAt: oauthRefreshTokens.createdAt,
        expiresAt: oauthRefreshTokens.expiresAt,
        rotatedAt: oauthRefreshTokens.rotatedAt,
      })
      .from(oauthRefreshTokens)
      .where(and(eq(oauthRefreshTokens.userId, userId), isNull(oauthRefreshTokens.revokedAt)))
      .orderBy(desc(oauthRefreshTokens.createdAt)),
    db
      .select()
      .from(mcpAuditLogs)
      .where(eq(mcpAuditLogs.userId, userId))
      .orderBy(desc(mcpAuditLogs.createdAt))
      .limit(AUDIT_LOG_LIST_LIMIT),
  ]);

  const oauthApps = groupActiveOAuthFamilies(refreshRows, now);
  return { pats, oauthApps, auditLogs };
}

interface RefreshFamilyRow {
  familyId: string;
  clientId: string;
  clientName: string;
  scopes: string[];
  createdAt: Date;
  expiresAt: Date;
  rotatedAt: Date | null;
}

function groupActiveOAuthFamilies(rows: readonly RefreshFamilyRow[], now: Date): OAuthAppGrantSummary[] {
  const grouped = new Map<string, { active: RefreshFamilyRow | null; earliestCreatedAt: Date }>();

  for (const row of rows) {
    const existing = grouped.get(row.familyId);
    const isActive = row.rotatedAt === null && row.expiresAt > now;

    if (existing === undefined) {
      grouped.set(row.familyId, {
        active: isActive ? row : null,
        earliestCreatedAt: row.createdAt,
      });
      continue;
    }

    if (row.createdAt < existing.earliestCreatedAt) {
      existing.earliestCreatedAt = row.createdAt;
    }
    if (isActive && (existing.active === null || row.createdAt > existing.active.createdAt)) {
      existing.active = row;
    }
  }

  const summaries: OAuthAppGrantSummary[] = [];
  for (const entry of grouped.values()) {
    if (entry.active === null) continue;
    summaries.push({
      familyId: entry.active.familyId,
      clientId: entry.active.clientId,
      clientName: entry.active.clientName,
      scopes: entry.active.scopes,
      createdAt: entry.earliestCreatedAt,
      expiresAt: entry.active.expiresAt,
    });
  }

  return summaries.toSorted((left, right) => right.createdAt.getTime() - left.createdAt.getTime());
}

/** Revokes a single PAT owned by `userId`. Returns true when an active PAT was revoked. */
export async function revokePat(
  db: Database,
  input: { userId: number; tokenId: string; now?: Date },
): Promise<boolean> {
  const at = input.now ?? new Date();
  const rows = await db
    .update(mcpTokens)
    .set({ revokedAt: at })
    .where(
      and(
        eq(mcpTokens.id, input.tokenId),
        eq(mcpTokens.userId, input.userId),
        eq(mcpTokens.kind, 'pat'),
        isNull(mcpTokens.revokedAt),
      ),
    )
    .returning({ id: mcpTokens.id });

  return rows.length > 0;
}

/**
 * Revokes all refresh tokens in `familyId` AND all `oauth_access` tokens for `(userId, clientId)`.
 * Returns true if at least one refresh or access token was newly revoked.
 */
export async function revokeOAuthFamily(
  db: Database,
  input: { userId: number; familyId: string; now?: Date },
): Promise<boolean> {
  const at = input.now ?? new Date();
  return db.transaction(async (tx) => {
    const [family] = await tx
      .select({ clientId: oauthRefreshTokens.clientId })
      .from(oauthRefreshTokens)
      .where(and(eq(oauthRefreshTokens.userId, input.userId), eq(oauthRefreshTokens.familyId, input.familyId)))
      .limit(1);

    if (family === undefined) return false;

    const revokedRefresh = await tx
      .update(oauthRefreshTokens)
      .set({ revokedAt: at })
      .where(
        and(
          eq(oauthRefreshTokens.userId, input.userId),
          eq(oauthRefreshTokens.familyId, input.familyId),
          isNull(oauthRefreshTokens.revokedAt),
        ),
      )
      .returning({ id: oauthRefreshTokens.id });

    const revokedAccess = await tx
      .update(mcpTokens)
      .set({ revokedAt: at })
      .where(
        and(
          eq(mcpTokens.userId, input.userId),
          eq(mcpTokens.kind, 'oauth_access'),
          eq(mcpTokens.clientId, family.clientId),
          isNull(mcpTokens.revokedAt),
        ),
      )
      .returning({ id: mcpTokens.id });

    return revokedRefresh.length > 0 || revokedAccess.length > 0;
  });
}

/**
 * Revokes all OAuth access tokens, refresh tokens, and unused auth codes for `userId`.
 * Called on password change and password reset. Personal Access Tokens are left intact.
 */
export async function revokeAllOAuthForUser(db: Database, userId: number, now: Date = new Date()): Promise<void> {
  await db.transaction(async (tx) => {
    await tx
      .update(mcpTokens)
      .set({ revokedAt: now })
      .where(and(eq(mcpTokens.userId, userId), eq(mcpTokens.kind, 'oauth_access'), isNull(mcpTokens.revokedAt)));
    await tx
      .update(oauthRefreshTokens)
      .set({ revokedAt: now })
      .where(and(eq(oauthRefreshTokens.userId, userId), isNull(oauthRefreshTokens.revokedAt)));
    await tx
      .update(oauthCodes)
      .set({ usedAt: now })
      .where(and(eq(oauthCodes.userId, userId), isNull(oauthCodes.usedAt)));
  });
}

/**
 * Authenticates an incoming MCP bearer token against `mcp_tokens` and verified `users`.
 * Enforces revocation, expiry, RFC 8707 audience matching, and throttled `lastUsedAt` updates.
 */
export async function resolveBearerToken(
  db: Database,
  input: { rawToken: string; expectedResource: string; now?: Date },
): Promise<ResolvedBearerToken | null> {
  const rawToken = input.rawToken.trim();
  if (rawToken === '') return null;

  const at = input.now ?? new Date();
  const tokenHash = sha256Hex(rawToken);

  const [row] = await db
    .select(mcpTokenPublicColumns)
    .from(mcpTokens)
    .innerJoin(users, and(eq(users.id, mcpTokens.userId), isNotNull(users.emailVerifiedAt)))
    .where(
      and(
        eq(mcpTokens.tokenHash, tokenHash),
        isNull(mcpTokens.revokedAt),
        or(isNull(mcpTokens.expiresAt), gt(mcpTokens.expiresAt, at)),
      ),
    )
    .limit(1);

  if (row === undefined) return null;
  if (row.resource.trim() === '' || !matchesResource({ requested: row.resource, expected: input.expectedResource })) {
    return null;
  }

  const parsedScopes = parseScopes(row.scopes);
  if (!parsedScopes.ok) return null;

  const shouldUpdateLastUsed =
    row.lastUsedAt === null || at.getTime() - row.lastUsedAt.getTime() >= LAST_USED_THROTTLE_MS;
  if (shouldUpdateLastUsed) {
    await db.update(mcpTokens).set({ lastUsedAt: at }).where(eq(mcpTokens.id, row.id));
  }

  return {
    tokenId: row.id,
    userId: row.userId,
    kind: row.kind,
    clientId: row.clientId,
    label: row.label,
    prefix: row.prefix,
    deviceId: mcpDeviceId(row.prefix),
    scopes: parsedScopes.scopes,
    resource: row.resource,
  };
}

/**
 * Records a metadata-only MCP tool invocation audit entry.
 * Fire-and-safe: logs a warning on write error and never stores learner text.
 */
export async function appendAuditLog(db: Database, input: AppendAuditLogInput): Promise<void> {
  try {
    await db.insert(mcpAuditLogs).values({
      userId: input.userId,
      tokenId: input.tokenId,
      toolName: input.toolName.slice(0, AUDIT_TOOL_NAME_MAX_LENGTH),
      outcome: input.outcome,
    });
  } catch (cause) {
    log.warn('MCP audit log write failed', {
      reason: cause instanceof Error ? cause.message : String(cause),
    });
  }
}

/**
 * Deletes expired or stale MCP OAuth artifacts and aged audit rows.
 * Personal Access Tokens (`kind = 'pat'`) are never deleted automatically.
 */
export async function pruneExpiredMcpData(db: Database, now: Date): Promise<void> {
  const codeCutoff = new Date(now.getTime() - CODE_RETENTION_MS);
  const tokenCutoff = new Date(now.getTime() - TOKEN_RETENTION_MS);
  const clientCutoff = new Date(now.getTime() - CLIENT_RETENTION_MS);
  const auditCutoff = new Date(now.getTime() - AUDIT_RETENTION_MS);

  await db.delete(oauthCodes).where(lt(oauthCodes.expiresAt, codeCutoff));
  await db
    .delete(mcpTokens)
    .where(
      and(
        eq(mcpTokens.kind, 'oauth_access'),
        or(lt(mcpTokens.expiresAt, tokenCutoff), lt(mcpTokens.revokedAt, tokenCutoff)),
      ),
    );
  await db
    .delete(oauthRefreshTokens)
    .where(or(lt(oauthRefreshTokens.expiresAt, tokenCutoff), lt(oauthRefreshTokens.revokedAt, tokenCutoff)));
  await db.delete(oauthClients).where(lt(oauthClients.lastUsedAt, clientCutoff));
  await db.delete(mcpAuditLogs).where(lt(mcpAuditLogs.createdAt, auditCutoff));
}
