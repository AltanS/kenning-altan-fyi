import type { EntryRow, FavoriteRow, KvValues, LearnerItem, ProfileRow, Stored } from '#app/lib/store/ports';
import { foldCard } from '#app/lib/tutor/schedule/fold';
import type { PlannerStore } from '#app/lib/tutor/today/ports';
import type { Card, ReviewEvent } from '#app/lib/tutor/types';

const STAMP = { lamport: 1, deviceId: 'phone', updatedAt: 0, deleted: false };

function stored<T>(row: T): Stored<T> {
  return { ...row, ...STAMP };
}

export interface FakeContent {
  profile?: ProfileRow[];
  items?: LearnerItem[];
  favorites?: FavoriteRow[];
  history?: EntryRow[];
  events?: ReviewEvent[];
  kv?: Partial<KvValues>;
}

/** The part of the store the planner reads, held in memory. Cards are the fold of the events. */
export function fakeStore(content: FakeContent): PlannerStore {
  const { profile = [], items = [], favorites = [], history = [], events = [], kv = {} } = content;
  const cards = (): Card[] =>
    [...new Set(events.map((event) => event.itemKey))].flatMap((itemKey) => foldCard(itemKey, events) ?? []);
  return {
    rows: {
      profile: { list: async () => profile.map(stored) },
      items: { list: async () => items.map(stored) },
      favorites: { list: async () => favorites.map(stored) },
      history: {
        get: async (id) => {
          const row = history.find((entry) => entry.id === id);
          return row === undefined ? null : stored(row);
        },
      },
    },
    reviews: {
      // Like the real log: everything by time, voids and voided answers included.
      recent: async (limit) => events.toSorted((a, b) => b.at - a.at).slice(0, limit),
      since: async (time) => events.filter((event) => event.at >= time),
      forItem: async (itemKey) => events.filter((event) => event.itemKey === itemKey),
    },
    cards: {
      due: async (day, limit) => cards().filter((card) => card.dueDay <= day).slice(0, limit),
      upcoming: async (fromDay, toDay) => cards().filter((card) => card.dueDay >= fromDay && card.dueDay <= toDay),
      getMany: async (keys) => keys.map((key) => cards().find((card) => card.itemKey === key) ?? null),
    },
    kv: { get: async (key) => kv[key] },
  };
}
