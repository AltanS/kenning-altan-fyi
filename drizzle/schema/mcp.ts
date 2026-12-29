/**
 * Hosted Cloud MCP credentials, OAuth 2.1 state, and metadata-only audit logs.
 *
 * Every user-owned table points at `users.id` with `onDelete: 'cascade'` so
 * deleting an account removes every token, grant, and audit row in one step
 * (`tests/integration/account-deletion.test.ts` guards this invariant).
 *
 * `mcp_audit_logs` records ONLY `(userId, tokenId, toolName, outcome, createdAt)`
 * and never stores spoken transcripts, answers, or typed text.
 */
import { type InferInsertModel, type InferSelectModel } from 'drizzle-orm';
import { index, integer, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';

import { users } from './users';

export type McpTokenKind = 'pat' | 'oauth_access';
export type McpAuditOutcome = 'ok' | 'denied' | 'error';

/**
 * Bearer tokens for `/mcp`: user-minted Personal Access Tokens (`kn_pat_`) and
 * short-lived OAuth 2.1 access tokens (`kn_at_`). Only the SHA-256 hash is stored.
 */
export const mcpTokens = pgTable(
  'mcp_tokens',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    kind: text('kind').$type<McpTokenKind>().notNull(),
    /** OAuth client_id or null for a Personal Access Token. */
    clientId: text('client_id'),
    /** User-chosen label (PAT) or resolved OAuth client name. */
    label: text('label').notNull(),
    /** Non-secret prefix shown in `/account/access` so the owner can tell tokens apart. */
    prefix: text('prefix').notNull(),
    tokenHash: text('token_hash').notNull().unique(),
    /** Canonical MCP resource URL (RFC 8707 audience). */
    resource: text('resource').notNull(),
    scopes: text('scopes').array().notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    lastUsedAt: timestamp('last_used_at', { withTimezone: true }),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('mcp_tokens_user_kind_idx').on(table.userId, table.kind),
    index('mcp_tokens_prefix_idx').on(table.prefix),
  ],
);

/**
 * Dynamic Client Registration (RFC 7591) fallback records for OAuth 2.1 clients
 * that do not use HTTPS Client ID Metadata Documents (CIMD). Pruned after 30 days idle.
 */
export const oauthClients = pgTable('oauth_clients', {
  clientId: text('client_id').primaryKey(),
  name: text('name').notNull(),
  redirectUris: text('redirect_uris').array().notNull(),
  grantTypes: text('grant_types').array().notNull(),
  tokenEndpointAuthMethod: text('token_endpoint_auth_method').default('none').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  lastUsedAt: timestamp('last_used_at', { withTimezone: true }).defaultNow().notNull(),
});

/** Single-use 5-minute OAuth 2.1 authorization codes bound to PKCE S256 and RFC 8707 resource. */
export const oauthCodes = pgTable(
  'oauth_codes',
  {
    codeHash: text('code_hash').primaryKey(),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    clientId: text('client_id').notNull(),
    clientName: text('client_name').notNull(),
    redirectUri: text('redirect_uri').notNull(),
    codeChallenge: text('code_challenge').notNull(),
    codeChallengeMethod: text('code_challenge_method').default('S256').notNull(),
    resource: text('resource').notNull(),
    scopes: text('scopes').array().notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    usedAt: timestamp('used_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('oauth_codes_user_idx').on(table.userId),
    index('oauth_codes_expires_idx').on(table.expiresAt),
  ],
);

/**
 * Rotating 30-day OAuth 2.1 refresh tokens. Each exchange marks `rotatedAt` and mints
 * a successor in the same `familyId`; replaying a rotated token revokes the whole family.
 */
export const oauthRefreshTokens = pgTable(
  'oauth_refresh_tokens',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    familyId: uuid('family_id').notNull(),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    clientId: text('client_id').notNull(),
    clientName: text('client_name').notNull(),
    tokenHash: text('token_hash').notNull().unique(),
    resource: text('resource').notNull(),
    scopes: text('scopes').array().notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    rotatedAt: timestamp('rotated_at', { withTimezone: true }),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('oauth_refresh_tokens_user_idx').on(table.userId, table.revokedAt),
    index('oauth_refresh_tokens_family_idx').on(table.familyId),
  ],
);

/** Metadata-only audit trail for MCP tool calls, pruned after 30 days. Never stores learner text. */
export const mcpAuditLogs = pgTable(
  'mcp_audit_logs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    tokenId: uuid('token_id').references(() => mcpTokens.id, { onDelete: 'set null' }),
    toolName: text('tool_name').notNull(),
    outcome: text('outcome').$type<McpAuditOutcome>().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('mcp_audit_logs_user_created_idx').on(table.userId, table.createdAt),
    index('mcp_audit_logs_created_idx').on(table.createdAt),
  ],
);

export type SelectMcpToken = InferSelectModel<typeof mcpTokens>;
export type InsertMcpToken = InferInsertModel<typeof mcpTokens>;
export type SelectOAuthClient = InferSelectModel<typeof oauthClients>;
export type InsertOAuthClient = InferInsertModel<typeof oauthClients>;
export type SelectOAuthCode = InferSelectModel<typeof oauthCodes>;
export type InsertOAuthCode = InferInsertModel<typeof oauthCodes>;
export type SelectOAuthRefreshToken = InferSelectModel<typeof oauthRefreshTokens>;
export type InsertOAuthRefreshToken = InferInsertModel<typeof oauthRefreshTokens>;
export type SelectMcpAuditLog = InferSelectModel<typeof mcpAuditLogs>;
export type InsertMcpAuditLog = InferInsertModel<typeof mcpAuditLogs>;
