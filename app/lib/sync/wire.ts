/**
 * CONTRACT 4 of 8. Target path in the app: app/lib/sync/wire.ts
 * Owner after the fan-out: lead. Shared by the sync client and the sync server.
 *
 * Base: design/O4/DESIGN.md sections 4.3 to 4.8 and 5, as they ran in the spike. Two changes: the collection `items` (O1),
 * and `s` in the head of a row, which says what its writer had seen.
 * The server validates each row alone with a zod schema per collection that infers WirePayload<C>.
 * Unknown fields of a payload are KEPT, so an older server does not strip the fields of a newer client.
 */
import type { JsonObject } from '#app/lib/json';
import type { Lang } from '#app/lib/lang';
import type { RowCollection, Rows } from '#app/lib/store/ports';
import type { ReviewEvent } from '#app/lib/tutor/types';

export const SYNC_VERSION = 2;

export const SYNC_COLLECTIONS = ['lists', 'listItems', 'notes', 'favorites', 'history', 'documents', 'profile', 'items', 'reviews'] as const;
export type SyncCollection = (typeof SYNC_COLLECTIONS)[number];

type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : never) : never;
/** Fails the compile when the wire and the store name different collections. */
export const WIRE_MATCHES_STORE: Same<SyncCollection, RowCollection | 'reviews'> = true;

type OmitEach<T, K extends PropertyKey> = T extends T ? Omit<T, K> : never;

/**
 * What `p` holds for a live row: the row without `id` and without `local`.
 * For 'reviews': the event without `id`. An event goes out with l = 1, d = its deviceId, u = its `at`.
 */
export type WirePayload<C extends SyncCollection> = C extends RowCollection ? OmitEach<Rows[C], 'id' | 'local'> : OmitEach<ReviewEvent, 'id'>;

/**
 * Versions of a row: their lamports, by the device that wrote them. A type and not an interface, because a
 * row that holds one is JSON.
 */
export type SeenVersions = { [deviceId: string]: number[] };

export interface WireHead {
  c: SyncCollection;
  id: string;
  /** lamport */
  l: number;
  /** deviceId */
  d: string;
  /** updatedAt */
  u: number;
  /**
   * Only on a note and on a list item, also on a deleted one: the earlier versions that the writer had in
   * front of them. A text that is not among them is kept beside this row (app/lib/store/kept-text.ts).
   * Empty: there was none. Absent: an older build wrote the row, so nobody knows. The server only stores it.
   */
  s?: SeenVersions;
}

/** `p` is null if and only if `del` is true. A tombstone carries no content. */
export type WireRow = WireHead & ({ del: true; p: null } | { del: false; p: JsonObject });

// POST /api/v2/sync/push
export interface PushRequest {
  deviceId: string;
  epoch: string | null;
  rows: WireRow[];
}

export type RejectReason = 'invalid' | 'too-large' | 'bad-text' | 'insert-only';

/**
 * The client moves its pull cursor to `after` only if its cursor equals `before`. Else it pulls.
 * A row in `rejected` loses its dirty flag and gets `refused`. The other rows were applied or were stale.
 */
export interface PushAnswer {
  epoch: string;
  before: number;
  after: number;
  rejected: { c: SyncCollection; id: string; reason: RejectReason }[];
}

// GET /api/v2/sync/pull?since=<seq>&epoch=<uuid>&limit=500      A pull never writes.
export interface PullQuery {
  since: number;
  epoch: string | null;
  limit?: number;
}

/** `blobVersion`: the version of the old v1 blob. When it grows, the client reads the blob and merges it again. */
export interface PullAnswer {
  epoch: string | null;
  rows: (WireRow & { seq: number })[];
  cursor: number;
  more: boolean;
  blobVersion: number;
}

/** 409 on push and pull: the server store of this account was replaced. Mark all rows dirty, start at 0. */
export interface EpochChanged {
  error: 'epoch-changed';
  epoch: string | null;
}

// POST /api/v2/sync/carry-over      no body, once per account, before the first pull
export interface CarryOverAnswer {
  state: 'copied' | 'already';
  rows: number;
}

// POST /api/v2/headwords/languages      signed in, at most 1000 ids
export interface HeadwordLanguagesRequest {
  ids: string[];
}
export interface HeadwordLanguagesAnswer {
  languages: Record<string, Lang>;
}

export const SYNC_PATHS = {
  push: '/api/v2/sync/push',
  pull: '/api/v2/sync/pull',
  carryOver: '/api/v2/sync/carry-over',
  headwordLanguages: '/api/v2/headwords/languages',
  /** Unchanged in this release. The new build reads it and never writes it. */
  blobV1: '/api/v1/sync/blob',
} as const;

/** Every v2 request and every v2 answer carries SYNC_HEADER with SYNC_VERSION. Answers are no-store. */
export const SYNC_HEADER = 'X-Kenning-Sync';
export const EXPECTED_USER_HEADER = 'X-Kenning-Expected-User';

/** One Web Lock covers a sync cycle and Erase. One tab syncs. */
export const SYNC_LOCK = 'kenning-sync';

/**
 * What the client does with an answer (design/O4/DESIGN.md section 4.6):
 *   network error, 500, 502, 503, 504            'retry-later'     wait 5 s, double up to 5 min, random spread
 *   401                                          'expired'         pause, no more requests
 *   412                                          'other-account'   pause, no more requests
 *   409                                          'epoch-changed'   restart from 0, once per cycle
 *   413 { error: 'account-full' }                'account-full'    pull goes on, push sends only batches of deletes until the next start
 *   413 { error: 'body-too-large' }              'body-too-large'  halve the batch
 *   426                                          'client-too-old'  stop, ask the worker for an update
 *   404, 405, not JSON, or no SYNC_HEADER        'server-too-old'  wait 60 s or more, no pause, rows stay dirty
 *   429                                          'too-fast'        wait Retry-After
 *   400                                          'client-bug'      report, stop until the next start
 */
export type SyncFailure =
  | 'retry-later'
  | 'expired'
  | 'other-account'
  | 'epoch-changed'
  | 'account-full'
  | 'body-too-large'
  | 'client-too-old'
  | 'server-too-old'
  | 'too-fast'
  | 'client-bug';

export const SYNC_LIMITS = {
  pushRows: 500,
  pushBytes: 1_048_576,
  /** The client sends at most this, to stay under pushBytes with the envelope. */
  pushBytesClient: 900_000,
  pullRows: 500,
  pullBytes: 1_048_576,
  idChars: 200,
  deviceIdChars: 64,
  lamportMax: 2 ** 40,
  /** In `s` of one row. The writer drops the oldest ones. */
  seenVersions: 32,
  seenDevices: 6,
  accountRows: 200_000,
  accountBytes: 64 * 1_048_576,
  requestsPerMinute: 120,
} as const;

/** The largest payload of one row, in bytes of its JSON text. */
export const ROW_BYTES = {
  lists: 8192,
  listItems: 8192,
  notes: 16_384,
  favorites: 8192,
  history: 8192,
  documents: 65_536,
  profile: 8192,
  items: 8192,
  reviews: 1024,
} satisfies Record<SyncCollection, number>;

/** Fixed ids, the same on every device and on the server. */
export function legacyReviewId(listItemId: string): string {
  return `legacy-review:${listItemId}`;
}
export function legacyExplanationId(askId: string | number): string {
  return `legacy:explanation:${askId}`;
}
export function legacyRoomId(roomId: string | number): string {
  return `legacy:room:${roomId}`;
}
