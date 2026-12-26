import 'dotenv/config';
import { QueryPromise } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import * as schema from './schema';
import { assertStartConfig, CONFIG } from '#config';
import { createServerLogger } from '@sprqvntrs/logger/server';
import { connectWithRetry } from './pool-retry';

const { logger } = createServerLogger({
  serviceName: 'database',
  pretty: process.env.NODE_ENV !== 'production',
});

/**
 * Database Connection Pool
 *
 * Uses pg.Pool for connection pooling instead of a single client connection.
 * Pool settings are configured via environment variables (see CONFIG.database.pool).
 *
 * IMPORTING THIS MODULE OPENS NOTHING. A prerender runs the whole server bundle
 * inside `pnpm build`, where there is no database and no secret, and a CLI
 * command that never queries should not wait for one either. The object below is
 * inert until the first query: no socket, no timer. What used to run at import,
 * the first connection with its retries and the stats timer, now starts with
 * the first `await poolInitialized` and the first connection.
 */
export const pool = new pg.Pool({
  connectionString: CONFIG.database.url,
  max: CONFIG.database.pool.max,
  min: CONFIG.database.pool.min,
  idleTimeoutMillis: CONFIG.database.pool.idleTimeoutMillis,
  connectionTimeoutMillis: CONFIG.database.pool.connectionTimeoutMillis,
  ssl: CONFIG.database.ssl ? { rejectUnauthorized: false } : undefined,
});

// Pool event monitoring
pool.on('connect', () => {
  logger.debug('New database connection established', {
    totalCount: pool.totalCount,
    idleCount: pool.idleCount,
    waitingCount: pool.waitingCount,
  });
});

pool.on('acquire', () => {
  logger.debug('Connection acquired from pool', {
    totalCount: pool.totalCount,
    idleCount: pool.idleCount,
    waitingCount: pool.waitingCount,
  });
});

pool.on('error', (err) => {
  logger.error('Unexpected error on idle client', { error: err });
});

pool.on('remove', () => {
  logger.debug('Connection removed from pool', {
    totalCount: pool.totalCount,
    idleCount: pool.idleCount,
    waitingCount: pool.waitingCount,
  });
});

export const db = drizzle(pool, { schema });

/**
 * The Drizzle instance, under the name every server module reads it by.
 *
 * IT IS THE ONLY HANDLE NOW. Until M189 this function lived in
 * `drizzle/tenant-db.ts` beside a `tenantDb(ctx)` wrapper that stamped an
 * `organization_id` onto every read and write, and the loud name was the
 * reminder that reaching past the wrapper was a decision. That wrapper is gone
 * with the organizations it scoped to: this installation had no tenants, and
 * every surviving table, the dictionary, the accounts, the enrichments and the
 * api keys, is global. The name survives the wrapper so that ~30 call sites did
 * not have to be rewritten to say `db` instead, and so that a reader who meets
 * it in `git log` finds it here rather than nowhere.
 */
export function getRawDb() {
  return db;
}

// Keep client export for backward compatibility (uses pool internally)
export const client = pool;

// Periodic pool stats logging (every 60 seconds) - only in production
let statsIntervalId: NodeJS.Timeout | undefined;
let poolClosed = false;

function startPoolStats(): void {
  if (!CONFIG.app.isProduction || poolClosed) return;
  statsIntervalId = setInterval(() => {
    const stats = {
      total: pool.totalCount,
      idle: pool.idleCount,
      waiting: pool.waitingCount,
    };

    if (pool.waitingCount > 5) {
      logger.warn('Connection pool under pressure', stats);
    } else {
      logger.info('Connection pool stats', stats);
    }
  }, 60000);
}

// From the first connection on, not from import: a running interval keeps a
// process alive, and a build that prerenders has to end by itself.
pool.once('connect', startPoolStats);

/**
 * Cleanly close the database pool.
 * Clears the stats interval timer before ending the pool so the
 * event loop can drain naturally. Safe to call multiple times.
 */
export async function closePool(): Promise<void> {
  if (poolClosed) return;
  poolClosed = true;

  if (statsIntervalId) {
    clearInterval(statsIntervalId);
    statsIntervalId = undefined;
  }

  await pool.end();
  logger.info('Database pool closed');
}

/**
 * Initialize and verify database pool connection.
 *
 * It checks the required configuration first, because this is the one step
 * `server.ts` waits for before it listens. The session secret is read at first
 * use since the storage became lazy, so without this check a server with no
 * secret would start and then answer every reader as signed out.
 *
 * Also ensures host-managed indexes on external-package tables (workflows
 * JSONB-tenancy index). Idempotent — safe on every boot.
 *
 * @param maxAttempts - retry budget for the initial connect. Pass `1` for
 *   fail-fast behaviour (CLI commands, tests). Default 6 ≈ ~61s worst case.
 */
async function initializePool(maxAttempts = 6): Promise<void> {
  assertStartConfig();
  try {
    const testClient = await connectWithRetry<pg.PoolClient>(pool, maxAttempts, { logger });
    if (!process.env.CLI_MODE) {
      logger.info('Database pool initialized successfully', {
        maxSize: CONFIG.database.pool.max,
        minSize: CONFIG.database.pool.min,
        idleTimeout: CONFIG.database.pool.idleTimeoutMillis,
        connectionTimeout: CONFIG.database.pool.connectionTimeoutMillis,
      });
    }
    testClient.release();

    // Host-managed indexes only need to exist while the long-running server
    // or worker is up. CLI processes start, run a single command, then call
    // pool.end() in their `.finally`; that races the fire-and-forget index
    // creation here. Skip in CLI mode.
    if (!process.env.CLI_MODE) {
      const { ensureHostIndexes } = await import('./host-indexes');
      await ensureHostIndexes(pool);
    }
  } catch (error) {
    logger.error('Failed to initialize database pool', { error: error instanceof Error ? error : String(error) });
    throw error;
  }
}

/**
 * The boot of the pool, as a promise that starts when somebody awaits it.
 *
 * `QueryPromise` is how every Drizzle query behaves: building one does nothing,
 * awaiting it runs it. The boot runs once, however many callers await it.
 */
class PoolBoot extends QueryPromise<void> {
  private boot: Promise<void> | undefined;

  execute(): Promise<void> {
    this.boot ??= initializePool();
    return this.boot;
  }
}

/**
 * Resolves when the first pool connection succeeds and `ensureHostIndexes` has
 * run. Rejects when the configuration is incomplete or all retries in
 * `connectWithRetry` are used up. Importers that need a live DB before doing
 * further work (e.g. `server.ts` before starting pg-boss) must `await` this.
 * Nothing happens until one of them does.
 */
export const poolInitialized: Promise<void> = new PoolBoot();
