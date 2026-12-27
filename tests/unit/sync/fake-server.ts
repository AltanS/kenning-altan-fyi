/**
 * The sync server in memory, with the rules of app/models/sync-rows.server.ts that a client can see: one
 * counter per account, the greater stamp wins, reviews are insert-only, the newest history stays, and every
 * answer says what time it is. It can lose an answer after the work is done, which is what a train tunnel does.
 */
import { z } from 'zod';

import type { JsonObject, JsonValue } from '#app/lib/json';
import { HISTORY_KEEP } from '#app/lib/store/ports';
import {
  EXPECTED_USER_HEADER,
  SYNC_HEADER,
  SYNC_LIMITS,
  SYNC_PATHS,
  type PullAnswer,
  type PushRequest,
  type WireRow,
} from '#app/lib/sync/wire';
import { NOW } from '../store/fixtures';

type StoredRow = PullAnswer['rows'][number];

interface Account {
  epoch: string;
  lastSeq: number;
  rows: Map<string, StoredRow>;
  hasCarriedOver: boolean;
}

export interface Seen {
  path: string;
  method: string;
  rows: number;
}

export type Interceptor = (request: Seen) => Response | 'lose-answer' | 'no-network' | undefined;

/** Postgres gives the fields of a payload back in an order of its own: the short names first. */
function asJsonb(row: StoredRow): StoredRow {
  return row.del ? row : { ...row, p: jsonbObject(row.p) };
}

function jsonbObject(value: JsonObject): JsonObject {
  const fields = Object.entries(value).toSorted(([a], [b]) => a.length - b.length || (a < b ? -1 : 1));
  return Object.fromEntries(fields.map(([key, child]) => [key, jsonbValue(child)]));
}

function jsonbValue(value: JsonValue): JsonValue {
  if (Array.isArray(value)) return value.map((each) => jsonbValue(each));
  return value instanceof Object ? jsonbObject(value) : value;
}

export class FakeServer {
  readonly accounts = new Map<number, Account>();
  readonly seen: Seen[] = [];
  /** Who the cookie of this browser names. null: nobody is signed in. */
  cookieUser: number | null = 4;
  oldDocument: { blobVersion: number; payload: JsonValue } | null = null;
  languages: Record<string, string> = {};
  legacy: WireRow[] = [];
  /** At this many live rows the account is full, and at this many deleted ones it takes no more deletes. */
  accountRows = Number.POSITIVE_INFINITY;
  /** The clock of the server, which goes with every answer. null: an answer without a date. */
  now: (() => number) | null = () => NOW;
  intercept: Interceptor = () => undefined;
  #epochs = 0;

  readonly fetch: typeof globalThis.fetch = async (input, init) => {
    const url = new URL(String(input), 'https://kenning.test');
    const text = await new Response(init?.body).text();
    const body: PushRequest | undefined = url.pathname === SYNC_PATHS.push ? pushBody.parse(JSON.parse(text)) : undefined;
    const request = { path: url.pathname, method: init?.method ?? 'GET', rows: body?.rows.length ?? 0 };
    this.seen.push(request);
    const special = this.intercept(request);
    if (special === 'no-network') throw new TypeError('Failed to fetch');
    if (special instanceof Response) return special;
    const answer = this.#answer({ url, text, body, headers: new Headers(init?.headers) });
    if (special === 'lose-answer') throw new TypeError('The connection was lost');
    if (this.now !== null && answer.type !== 'opaqueredirect') answer.headers.set('Date', new Date(this.now()).toUTCString());
    return answer;
  };

  count(path: string): number {
    return this.seen.filter((request) => request.path === path).length;
  }

  account(userId: number): Account {
    const known = this.accounts.get(userId);
    if (known !== undefined) return known;
    this.#epochs += 1;
    const created = { epoch: `epoch-${this.#epochs}`, lastSeq: 0, rows: new Map(), hasCarriedOver: false };
    this.accounts.set(userId, created);
    return created;
  }

  /** The names or texts of all live rows of an account, for a quick look. */
  live(userId: number): string[] {
    return [...this.account(userId).rows.values()].filter((row) => !row.del).map((row) => `${row.c}/${row.id}`);
  }

  write(userId: number, rows: readonly WireRow[]): void {
    const account = this.account(userId);
    for (const row of rows) {
      account.lastSeq += 1;
      const key = `${row.c}/${row.id}`;
      const mine = account.rows.get(key);
      const wins = mine === undefined || (row.c !== 'reviews' && (row.l > mine.l || (row.l === mine.l && row.d > mine.d)));
      if (wins) account.rows.set(key, asJsonb({ ...row, seq: account.lastSeq }));
    }
    const history = [...account.rows].filter(([, row]) => row.c === 'history' && !row.del).toSorted(([, a], [, b]) => b.seq - a.seq);
    for (const [key] of history.slice(HISTORY_KEEP)) account.rows.delete(key);
  }

  #answer({ url, text, body, headers }: { url: URL; text: string; body?: PushRequest; headers: Headers }): Response {
    const { cookieUser } = this;
    if (url.pathname === '/sign-out') {
      this.cookieUser = null;
      return opaqueRedirect();
    }
    const isOldRoute = url.pathname === SYNC_PATHS.blobV1;
    if (!isOldRoute && headers.get(SYNC_HEADER) !== '2') return json({ error: 'client-too-old' }, 426);
    if (cookieUser === null) return json({ error: 'unauthorized' }, 401);
    if (headers.get(EXPECTED_USER_HEADER) !== String(cookieUser)) return json({ error: 'account-mismatch' }, 412);
    switch (url.pathname) {
      case SYNC_PATHS.carryOver:
        return this.#carryOver(cookieUser);
      case SYNC_PATHS.pull:
        return this.#pull(cookieUser, url.searchParams);
      case SYNC_PATHS.push:
        return body === undefined ? json({ error: 'invalid' }, 400) : this.#push(cookieUser, body);
      case SYNC_PATHS.blobV1:
        return this.oldDocument === null ? json({}, 404) : Response.json({ ...this.oldDocument, createdAt: '' });
      case SYNC_PATHS.headwordLanguages: {
        const { ids } = z.object({ ids: z.array(z.string()) }).parse(JSON.parse(text));
        return json({ languages: Object.fromEntries(Object.entries(this.languages).filter(([id]) => ids.includes(id))) });
      }
      default:
        return new Response('<!doctype html>', { status: 404, headers: { 'Content-Type': 'text/html' } });
    }
  }

  #carryOver(userId: number): Response {
    const account = this.account(userId);
    if (account.hasCarriedOver) return json({ state: 'already', rows: 0 });
    account.hasCarriedOver = true;
    this.write(userId, this.legacy);
    return json({ state: 'copied', rows: this.legacy.length });
  }

  #pull(userId: number, query: URLSearchParams): Response {
    const account = this.account(userId);
    const since = Number(query.get('since'));
    const epoch = query.get('epoch') ?? '';
    const isSameCopy = epoch === '' ? since === 0 : epoch === account.epoch;
    if (!isSameCopy || since > account.lastSeq) return json({ error: 'epoch-changed', epoch: account.epoch }, 409);
    const newer = [...account.rows.values()].filter((row) => row.seq > since).toSorted((a, b) => a.seq - b.seq);
    const rows = newer.slice(0, Math.min(Number(query.get('limit')), SYNC_LIMITS.pullRows));
    const cursor = rows.at(-1)?.seq ?? account.lastSeq;
    const more = rows.length > 0 && cursor < account.lastSeq;
    return json({ epoch: account.epoch, rows, cursor, more, blobVersion: this.oldDocument?.blobVersion ?? 0 });
  }

  #push(userId: number, { epoch, rows }: PushRequest): Response {
    const account = this.account(userId);
    if (epoch !== null && epoch !== account.epoch) return json({ error: 'epoch-changed', epoch: account.epoch }, 409);
    if (rows.length > SYNC_LIMITS.pushRows) return json({ error: 'body-too-large' }, 413);
    const before = account.lastSeq;
    const kept = new Map(account.rows);
    this.write(userId, rows);
    if (this.#outgrows({ before: kept, after: account.rows })) {
      account.rows = kept;
      account.lastSeq = before;
      return json({ error: 'account-full' }, 413);
    }
    return json({ epoch: account.epoch, before, after: account.lastSeq, rejected: [] });
  }

  /** Measured after the write, like the server does it: a full account may get smaller, but not larger. */
  #outgrows({ before, after }: { before: ReadonlyMap<string, StoredRow>; after: ReadonlyMap<string, StoredRow> }): boolean {
    return [false, true].some((deleted) => {
      const had = countOf(before, { deleted });
      return had >= this.accountRows && countOf(after, { deleted }) > had;
    });
  }
}

/** As a browser shows a redirect that it was told not to follow. */
export function opaqueRedirect(): Response {
  return Object.defineProperty(new Response(null), 'type', { value: 'opaqueredirect' });
}

function countOf(rows: ReadonlyMap<string, StoredRow>, { deleted }: { deleted: boolean }): number {
  return [...rows.values()].filter((row) => row.del === deleted).length;
}

type SentJson = JsonValue | PullAnswer;

const pushBody = z.object({ deviceId: z.string().min(1), epoch: z.string().nullable(), rows: z.array(z.custom<WireRow>()) });

export function json(body: SentJson, status = 200, headers: Record<string, string> = {}): Response {
  return Response.json(body, { status, headers: { [SYNC_HEADER]: '2', ...headers } });
}
