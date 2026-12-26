/**
 * The page's side of the maker. It starts the worker at the first use, keeps what the worker said last, and
 * passes commands on. It never sees the key.
 */
import { OPEN_DATABASE } from '#app/lib/store/app-device';
import { makerStore } from '#app/lib/store/maker-store';
import type { PriceGuess } from './estimate';
import { isStillWaiting, startsWaiting } from './go-pending';
import { makerBusy } from './maker-busy';
import type { Models } from './model-choice';
import type { MakerProblem } from './problem';
import { wishDraft } from './wish-draft';
import type { Account, MakerCommand, MakerEvent, RunView } from './worker/protocol';

export interface MakerSnapshot {
  /** null until the worker has answered. */
  account: Account | null;
  run: RunView | null;
  /** The worker has said what run it has kept, also when that is none. */
  isRunKnown: boolean;
  /** Every "price" answered so far, by `priceName`. */
  prices: ReadonlyMap<string, PriceGuess | null>;
  /** Why the last thing about the account did not work. */
  accountProblem: MakerProblem | null;
  /** "Go on" was asked for and waits for the calls from before "Stop". */
  isGoPending: boolean;
  /** The answer to the last "price". */
  price: Extract<MakerEvent, { type: 'price' }> | null;
}

export function priceName({ advanced, fast }: Models): string {
  return `${advanced} ${fast}`;
}

const EMPTY: MakerSnapshot = { account: null, run: null, isRunKnown: false, isGoPending: false, prices: new Map(), accountProblem: null, price: null };

let worker: Worker | null = null;
let snapshot = EMPTY;
const listeners = new Set<() => void>();

function set(next: MakerSnapshot): void {
  snapshot = next;
  for (const listener of listeners) listener();
}

function start(): Worker {
  if (worker !== null) return worker;
  worker = new Worker(new URL('./worker/own-course-maker.worker.ts', import.meta.url), { type: 'module' });
  worker.addEventListener('message', ({ data }: MessageEvent<MakerEvent>) => {
    if (data.type === 'run') {
      makerBusy.set(data.run?.status === 'planning' || data.run?.status === 'making');
      set({ ...snapshot, run: data.run, isRunKnown: true, isGoPending: isStillWaiting(snapshot.isGoPending, data.run) });
      return;
    }
    if (data.type === 'price') {
      set({ ...snapshot, price: data, prices: new Map(snapshot.prices).set(priceName(data.models), data.price) });
      return;
    }
    set({ ...snapshot, account: data.account, accountProblem: data.problem });
  });
  worker.postMessage({ type: 'open', database: OPEN_DATABASE } satisfies MakerCommand, []);
  return worker;
}

/** For `useSyncExternalStore`: `subscribe` starts the worker. */
export const maker = {
  send(command: Exclude<MakerCommand, { type: 'open' }>): void {
    start().postMessage(command, []);
    if (startsWaiting(command, snapshot.run)) set({ ...snapshot, isGoPending: true });
  },
  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    start();
    return () => listeners.delete(listener);
  },
  snapshot: (): MakerSnapshot => snapshot,
  serverSnapshot: (): MakerSnapshot => EMPTY,
};

/** For sign-out: the worker and the key in its memory go, and a key that was kept on the device. */
export async function forgetMaker(): Promise<void> {
  worker?.terminate();
  worker = null;
  set(EMPTY);
  makerBusy.set(false);
  wishDraft.clear();
  await makerStore(OPEN_DATABASE).writeKey(null);
}
