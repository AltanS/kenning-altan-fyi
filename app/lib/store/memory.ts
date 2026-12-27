/**
 * The in-memory store, for tests and for a page that shows a component on its own.
 *
 * It keeps the promises of the ports exactly as the Dexie store does. One contract suite runs against
 * both (tests/unit/store/store-contract.ts), so a screen that works here works on a device. It has no
 * second tab, and a reload empties it.
 */
import type { JsonValue } from '#app/lib/json';
import { reportError } from '#app/lib/report-error';
import { DAY_MS, type Card, type FoldCard, type ReviewEvent } from '#app/lib/tutor/types';
import { unconfirmedClock, type Clock } from './clock';
import { assertCourseFits } from './course-versions';
import { keptCourse } from './kept-course';
import { keptText, seenBefore } from './kept-text';
import { parseKv, parseOwner, type KvKey } from './kv-values';
import {
  HISTORY_KEEP,
  HISTORY_MAX_AGE_DAYS,
  type Cards,
  type Collection,
  type Device,
  type Live,
  type ReviewLog,
  type RowCollection,
  type Rows,
  type Store,
  type Stored,
  type WriteOptions,
} from './ports';
import { isSameValue } from './same-value';
import {
  adoptedOwner,
  compareIds,
  duplicateEvent,
  editBy,
  editedRow,
  forNextAccount,
  indexFor,
  isLive,
  ROW_COLLECTIONS,
  tombstoneOf,
  toEvent,
  toStored,
  toStoredList,
  UNSENT,
  visible,
  type SavedEvent,
  type SavedRow,
} from './saved-row';
import { StoreError } from './store-error';
import { wellFormedRow, wellFormedText } from './well-formed';

export interface MemoryStoreOptions {
  /** Without a fold the log is kept and no card is written. A test that reads cards passes one. */
  fold?: FoldCard;
  now?: () => number;
  /** Without it, `now` counts as a time that no server has confirmed. */
  clock?: Clock;
}

type Tables = { [C in RowCollection]: Map<string, SavedRow<Rows[C]>> };

interface Memory {
  deviceId: string;
  clock: Clock;
  tables: Tables;
  events: Map<string, SavedEvent>;
  cards: Map<string, Card>;
  kv: Map<KvKey, JsonValue>;
  watchers: Set<() => void>;
  isErased: boolean;
}

export function createMemoryStore({ fold = () => null, now = Date.now, clock = unconfirmedClock(now) }: MemoryStoreOptions = {}): Store {
  const deviceId = crypto.randomUUID();
  const memory: Memory = {
    deviceId,
    clock,
    tables: {
      lists: new Map(),
      listItems: new Map(),
      notes: new Map(),
      favorites: new Map(),
      history: new Map(),
      documents: new Map(),
      profile: new Map(),
      items: new Map(),
    },
    events: new Map(),
    cards: new Map(),
    kv: new Map([['deviceId', deviceId]]),
    watchers: new Set(),
    isErased: false,
  };
  return {
    rows: memoryRows(memory),
    reviews: memoryReviews(memory, fold),
    cards: memoryCards(memory),
    kv: {
      get: (key) => read(memory, () => parseKv(key, memory.kv.get(key))),
      set: (key, value) => write(memory, () => void memory.kv.set(key, structuredClone(value))),
    },
    device: memoryDevice(memory),
    live: { watch: (query, onValue, onError) => watch({ memory, query, onValue, onError }) },
  };
}

/** Answers are copies, as from IndexedDB, so a caller that changes one changes nothing in the store. */
async function read<T>(memory: Memory, work: () => T): Promise<T> {
  if (memory.isErased) throw new StoreError({ kind: 'closed', message: 'The store was erased.' });
  return structuredClone(work());
}

/** `work` has no await in it, so no other write can land in the middle. That is its transaction. */
async function write<T>(memory: Memory, work: () => T): Promise<T> {
  const answer = await read(memory, work);
  for (const refresh of memory.watchers) refresh();
  return answer;
}

function memoryRows(memory: Memory): Store['rows'] {
  const { listItems } = memory.tables;
  return {
    lists: {
      ...collection(memory, 'lists'),
      remove: (asked) =>
        write(memory, () => {
          const id = wellFormedText(asked);
          entomb({ memory, name: 'lists', id });
          const items = toStoredList([...listItems.values()]).filter((item) => item.listId === id);
          for (const item of items) entomb({ memory, name: 'listItems', id: item.id });
        }),
    },
    listItems: collection(memory, 'listItems'),
    notes: collection(memory, 'notes'),
    favorites: collection(memory, 'favorites'),
    history: {
      ...collection(memory, 'history'),
      put: (row) =>
        write(memory, () => {
          const saved = save({ memory, name: 'history', row });
          pruneHistory(memory);
          return saved;
        }),
    },
    documents: collection(memory, 'documents'),
    profile: collection(memory, 'profile'),
    items: collection(memory, 'items'),
  };
}

function collection<C extends RowCollection>(memory: Memory, name: C): Collection<Rows[C]> {
  const table: Tables[C] = memory.tables[name];
  return {
    get: (id) => read(memory, () => toStored(table.get(wellFormedText(id)))),
    list: () => read(memory, () => toStoredList([...table.values()])),
    where: (field, value) =>
      read(memory, () => {
        indexFor({ collection: name, field });
        return toStoredList([...table.values()].filter((row) => isLive(row) && row[field] === value));
      }),
    put: (row, { over } = {}) => write(memory, () => save({ memory, name, row, over })),
    remove: (id, { over } = {}) => write(memory, () => entomb({ memory, name, id: wellFormedText(id), over })),
  };
}

interface WriteIn<C extends RowCollection> extends WriteOptions<Rows[C]> {
  memory: Memory;
  name: C;
}

function save<C extends RowCollection>({ memory, name, row, over }: WriteIn<C> & { row: Rows[C] }): Stored<Rows[C]> {
  const table: Tables[C] = memory.tables[name];
  const current = table.get(wellFormedText(row.id));
  const seen = seenBefore({ collection: name, current, over });
  const next = editedRow({ row: structuredClone(row), current, edit: editBy(memory), seen });
  assertCourseFits({ row: next, current });
  table.set(next.id, next);
  keepLoser({ memory, name, winner: next, loser: current });
  return visible(next);
}

function entomb<C extends RowCollection>({ memory, name, id, over }: WriteIn<C> & { id: string }): void {
  const table: Tables[C] = memory.tables[name];
  const current = table.get(id);
  if (!isLive(current)) return;
  const next = tombstoneOf({ id, current, edit: editBy(memory), seen: seenBefore({ collection: name, current, over }) });
  table.set(id, next);
  keepLoser({ memory, name, winner: next, loser: current });
}

interface Replaced<C extends RowCollection> {
  memory: Memory;
  name: C;
  winner: SavedRow<Rows[C]>;
  loser: SavedRow<Rows[C]> | undefined;
}

function keepLoser<C extends RowCollection>({ memory, name, winner, loser }: Replaced<C>): void {
  if (loser === undefined) return;
  const kept = keptText({ collection: name, winner, loser });
  if (kept !== null && !memory.tables.notes.has(kept.id)) memory.tables.notes.set(kept.id, kept);
  const table: Tables[C] = memory.tables[name];
  const copy = keptCourse({ winner, loser });
  if (copy !== null && !table.has(copy.id)) table.set(copy.id, copy);
}

/** Pruned entries leave no tombstone: they are old, the reader did not delete them. */
function pruneHistory({ tables, clock }: Memory): void {
  const oldestFirst = toStoredList([...tables.history.values()]).toSorted((a, b) => a.at - b.at);
  const cutoff = clock.isConfirmed() ? clock.now() - HISTORY_MAX_AGE_DAYS * DAY_MS : -Infinity;
  const surplus = oldestFirst.length - HISTORY_KEEP;
  for (const [index, entry] of oldestFirst.entries()) {
    if (entry.at < cutoff || index < surplus) tables.history.delete(entry.id);
  }
}

function memoryReviews(memory: Memory, fold: FoldCard): ReviewLog {
  const { events, cards } = memory;
  const log = () => inLogOrder([...events.values()].map((event) => toEvent(event)));
  return {
    append: (event) =>
      write(memory, () => {
        if (events.has(event.id)) throw duplicateEvent(event.id);
        const ofItem = inLogOrder([...log().filter((known) => known.itemKey === event.itemKey), event]);
        // Folded before anything is written: a fold that throws must leave no event behind.
        const card = fold(event.itemKey, structuredClone(ofItem));
        events.set(event.id, { ...wellFormedRow(structuredClone(event)), dirty: UNSENT });
        if (card === null) cards.delete(event.itemKey);
        if (card !== null) cards.set(event.itemKey, structuredClone(card));
        return card;
      }),
    recent: (limit) => read(memory, () => log().toReversed().slice(0, limit)),
    since: (time) => read(memory, () => log().filter((event) => event.at >= time)),
    forItem: (itemKey) => read(memory, () => log().filter((event) => event.itemKey === itemKey)),
  };
}

/** By time, then id. */
function inLogOrder(events: readonly ReviewEvent[]): ReviewEvent[] {
  return events.toSorted((a, b) => a.at - b.at || compareIds(a.id, b.id));
}

function memoryCards(memory: Memory): Cards {
  const { cards } = memory;
  const between = (fromDay: number, toDay: number) =>
    [...cards.values()]
      .filter((card) => card.dueDay >= fromDay && card.dueDay <= toDay)
      .toSorted((a, b) => a.dueDay - b.dueDay || compareIds(a.itemKey, b.itemKey));
  return {
    due: (day, limit) => read(memory, () => between(-Infinity, day).slice(0, limit)),
    countDue: (day) => read(memory, () => between(-Infinity, day).length),
    upcoming: (fromDay, toDay) => read(memory, () => between(fromDay, toDay)),
    get: (itemKey) => read(memory, () => cards.get(itemKey) ?? null),
    getMany: (itemKeys) => read(memory, () => itemKeys.map((itemKey) => cards.get(itemKey) ?? null)),
  };
}

function memoryDevice(memory: Memory): Device {
  const { kv, tables, events, watchers } = memory;
  const owner = () => parseOwner(kv.get('ownerUserId'));
  return {
    owner: () => read(memory, owner),
    adopt: (userId) =>
      write(memory, () => {
        if (kv.has('leftOver')) throw new StoreError({ kind: 'other-owner', message: 'The words here are left over. No account takes them over unasked.' });
        kv.set('ownerUserId', adoptedOwner({ current: owner(), userId }));
      }),
    // Nothing here ever sends a row, so every row and event is unsent already.
    detach: () =>
      write(memory, () => {
        for (const name of ROW_COLLECTIONS) detachTable(tables, name);
        for (const key of ['ownerUserId', 'syncCursor', 'syncPause'] as const) kv.delete(key);
        kv.set('leftOver', { leftBy: [] });
      }),
    isLeftOver: () => read(memory, () => kv.has('leftOver')),
    unsentCount: () => read(memory, () => Object.values(tables).reduce((sum, table) => sum + table.size, events.size)),
    refusedCount: () => read(memory, () => ({ tooLong: 0, unreadable: 0 })),
    otherAccounts: () => read(memory, () => ({ count: 0, unsent: 0 })),
    erase: async () => {
      memory.isErased = true;
      watchers.clear();
    },
  };
}

function detachTable<C extends RowCollection>(tables: Tables, name: C): void {
  const table: Tables[C] = tables[name];
  for (const [id, row] of table) {
    if (isLive(row)) table.set(id, forNextAccount(row));
    if (!isLive(row)) table.delete(id);
  }
}

interface WatchOptions<T> {
  memory: Memory;
  query: () => Promise<T>;
  onValue: (value: T) => void;
  onError: Parameters<Live['watch']>[2];
}

/** Every write runs every query again. A caller hears only of an answer that reads differently. */
function watch<T>({ memory, query, onValue, onError = reportError }: WatchOptions<T>): () => void {
  let last: { value: T } | null = null;
  let newestRun = 0;

  async function run(): Promise<void> {
    newestRun += 1;
    const thisRun = newestRun;
    let value: T;
    try {
      value = await query();
    } catch (cause) {
      if (thisRun === newestRun) onError(cause);
      return;
    }
    // A newer run has started, or the caller stopped watching.
    if (thisRun !== newestRun) return;
    if (last !== null && isSameValue(last.value, value)) return;
    last = { value };
    onValue(value);
  }

  const refresh = () => void run();
  memory.watchers.add(refresh);
  refresh();
  return () => {
    newestRun += 1;
    memory.watchers.delete(refresh);
  };
}
