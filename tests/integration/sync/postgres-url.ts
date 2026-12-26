/**
 * Points the application at the Postgres server of these tests, before it loads.
 *
 * NO `PG_URL`, NO RUN: the import throws. These cases are the only proof that no
 * row is ever skipped and that no account sees another one, so a run that quietly
 * skips them must not look like a run that passed.
 *
 * IT IS A FILE OF ITS OWN because `app/config` reads the environment when it is
 * imported, and imports run in order. `harness.ts` imports this one first.
 */
import { randomUUID } from 'node:crypto';

function readUrl(): URL {
  const { PG_URL } = process.env;
  if (PG_URL === undefined || PG_URL === '') {
    throw new Error(
      'tests/integration/sync needs PG_URL, a Postgres server on which it may create databases, ' +
        'for example PG_URL=postgres://postgres:postgres@127.0.0.1:5498/postgres',
    );
  }
  return new URL(PG_URL);
}

/** The server. Each test file creates its own database on it and drops it again. */
export const SERVER_URL = readUrl();
export const DB_NAME = `kenning_sync_${randomUUID().replaceAll('-', '')}`;
export const DB_HOST = SERVER_URL.hostname;

Object.assign(process.env, {
  DB_HOST,
  DB_PORT: SERVER_URL.port === '' ? '5432' : SERVER_URL.port,
  DB_USER: decodeURIComponent(SERVER_URL.username),
  DB_PASSWORD: decodeURIComponent(SERVER_URL.password),
  DB_NAME,
  // Forty pushes at once, each with a connection of its own.
  DB_POOL_MAX: '50',
});
