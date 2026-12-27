/**
 * What a reader can do with the words that are left over on this device (app/lib/store/left-over.ts).
 *
 * Every step looks again which databases are left over. Another tab may have settled it since the screen
 * showed the number.
 */
import { findLeftOver, leaveDatabase, type LeftOver } from '#app/lib/store/account-databases';
import { appDevice, OPEN_DATABASE } from '#app/lib/store/app-device';
import type { DeviceStore } from '#app/lib/store/dexie-store';
import { forgetAccountGone } from './gone-account';
import { emptyForGood, openLeftOver } from './keep-data-without-account';

/** The databases that the reader was told about. */
export interface Answer {
  names: readonly string[];
  userId: number;
}

export interface LeftOverWords {
  find(): Promise<LeftOver[]>;
  /**
   * Moves the words into the account whose words this page shows. `noPlace`: how many lookups found the history of
   * the account full. They stay where they are.
   */
  add(answer: Answer): Promise<{ noPlace: number }>;
  /** They stay where they are, and this account is not asked again. */
  leave(answer: Answer): Promise<void>;
  remove(names: readonly string[]): Promise<void>;
  /** Loads the page again on that database. For a reader without an account. */
  show(name: string): void;
  /** Calls back after each of these in this tab. Returns the function that stops it. */
  subscribe(onChange: () => void): () => void;
}

export interface LeftOverWordsDeps {
  device: Pick<DeviceStore, 'takeIn'>;
  /** The database of this page. */
  open: string;
  loadAgain: () => void;
}

export function createLeftOverWords({ device, open, loadAgain }: LeftOverWordsDeps): LeftOverWords {
  const listeners = new Set<() => void>();

  async function settle(names: readonly string[], work: (name: string) => Promise<void>): Promise<void> {
    try {
      for (const { name } of await findLeftOver(open)) {
        if (names.includes(name)) await work(name);
      }
    } finally {
      // Also after a failure, because one of two can be done.
      for (const listener of listeners) listener();
    }
  }

  return {
    find: () => findLeftOver(open),
    add: async ({ names, userId }) => {
      let noPlace = 0;
      await settle(names, async (name) => {
        noPlace += (await device.takeIn({ name, userId })).noPlace;
      });
      return { noPlace };
    },
    leave: ({ names, userId }) => settle(names, (name) => leaveDatabase({ name, userId })),
    remove: async (names) => {
      await settle(names, (name) => emptyForGood(name));
      // It says that everything is still here.
      forgetAccountGone();
    },
    show: (name) => {
      if (!openLeftOver(name)) throw new Error('The browser did not keep the name of the database.');
      loadAgain();
    },
    subscribe: (onChange) => {
      listeners.add(onChange);
      return () => {
        listeners.delete(onChange);
      };
    },
  };
}

/** The pages of the notebook show most of what there is. */
export const leftOverWords: LeftOverWords = createLeftOverWords({
  device: appDevice,
  open: OPEN_DATABASE,
  loadAgain: () => globalThis.location.assign('/history'),
});
