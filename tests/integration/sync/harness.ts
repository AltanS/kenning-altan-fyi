/**
 * A database with the real migrations, signed-in readers, and requests to the
 * real route files.
 *
 * IMPORT THIS FILE FIRST. It decides which database the application talks to, and
 * it refuses to run against any other one.
 */
import { DB_NAME, SERVER_URL } from './postgres-url';

import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { after, before } from 'node:test';

import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import pg from 'pg';
import { RouterContextProvider, type LoaderFunctionArgs } from 'react-router';
import type { z } from 'zod';

import { SYNC_HEADER, SYNC_VERSION, type WireRow } from '../../../app/lib/sync/wire';
import { CONFIG } from '../../../app/config';
import { closePool, pool } from '../../../drizzle/db';
import { createTestUserSession, type TestUserSession } from '../../fixtures/user-session';

async function onServer(statement: string): Promise<void> {
  const client = new pg.Client({ connectionString: SERVER_URL.href });
  await client.connect();
  try {
    await client.query(statement);
  } finally {
    await client.end();
  }
}

before(async () => {
  assert.equal(CONFIG.database.name, DB_NAME, 'harness.ts must be the first import of the test file');
  // With the word order of a language, as a production server has. The small
  // Postgres images sort by bytes, which would hide a missing `COLLATE "C"`.
  await onServer(`CREATE DATABASE ${DB_NAME} TEMPLATE template0 LOCALE_PROVIDER icu ICU_LOCALE 'en-US'`);
  await migrate(drizzle(pool), { migrationsFolder: 'drizzle/migrations' });
});

after(async () => {
  await closePool();
  await onServer(`DROP DATABASE IF EXISTS ${DB_NAME} WITH (FORCE)`);
});

/** A new confirmed account. The database goes away as a whole, so nobody disposes of it. */
export function newReader(label = 'sync'): Promise<TestUserSession> {
  return createTestUserSession(label);
}

type Handler = (args: LoaderFunctionArgs) => Promise<Response>;

/** The two exports that every sync route has. The method decides which one React Router calls. */
interface Route {
  loader: Handler;
  action: Handler;
}

export interface Call {
  path: string;
  method?: 'GET' | 'POST';
  /** The named pieces of the path, as React Router reads them. */
  params?: Record<string, string>;
  reader?: TestUserSession;
  /** Sent as JSON. */
  json?: object;
  /** Sent as it is. */
  body?: BodyInit;
  /** On top of the headers of a well-behaved client. `null` leaves one of them out. */
  headers?: Record<string, string | null>;
}

/** Sends what the sync client sends, with whatever the case wants to change about it. */
export async function send(route: Route, call: Call): Promise<Response> {
  const method = call.method ?? 'POST';
  const headers = new Headers({ [SYNC_HEADER]: String(SYNC_VERSION) });
  if (call.reader !== undefined) {
    headers.set('Cookie', call.reader.cookie);
    headers.set('X-Kenning-Expected-User', String(call.reader.userId));
  }
  for (const [name, value] of Object.entries(call.headers ?? {})) {
    headers.delete(name);
    if (value !== null) headers.set(name, value);
  }

  const body = call.json === undefined ? call.body : JSON.stringify(call.json);
  const request = new Request(new URL(call.path, 'https://kenning.test'), {
    method,
    headers,
    ...(body !== undefined && { body, duplex: 'half' }),
  });
  const args = { request, url: new URL(request.url), pattern: call.path, params: call.params ?? {}, context: new RouterContextProvider() };
  return method === 'GET' ? route.loader(args) : route.action(args);
}

/** The status and the parsed body, and a check of the headers that every v2 answer has to carry. */
export async function read<T>(response: Response, schema: z.ZodType<T>): Promise<{ status: number; body: T }> {
  assert.equal(response.headers.get(SYNC_HEADER), String(SYNC_VERSION), 'every answer names the sync version');
  assert.equal(response.headers.get('Cache-Control'), 'no-store', 'no answer may be stored');
  return { status: response.status, body: schema.parse(await response.json()) };
}

/** Runs the real command line against the database of these tests. */
export function cli(...args: readonly string[]): Promise<{ code: number; output: string }> {
  return new Promise((resolve) => {
    const child = execFile(
      process.execPath,
      ['--import', 'tsx', 'cli/index.ts', '--no-color', ...args],
      { env: { ...process.env, APP_URL: 'https://app.example' } },
      (_error, stdout, stderr) => resolve({ code: child.exitCode ?? -1, output: `${stdout}${stderr}` }),
    );
  });
}

/** A list, the simplest live row. */
export function listRow(id: string, stamp: { l?: number; d?: string; name?: string } = {}): WireRow {
  const { l = 1, d = 'device-a', name = id } = stamp;
  return { c: 'lists', id, l, d, u: 1_766_000_000_000, del: false, p: { name, languagePair: 'de-en' } };
}
