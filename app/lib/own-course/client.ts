/**
 * The page's side of the maker. It starts the worker at the first use, keeps what the worker said last, and
 * passes commands on. It never sees the key.
 */
import { OPEN_DATABASE } from '#app/lib/store/app-device';
import { makerStore } from '#app/lib/store/maker-store';
import type { MakerProblem } from './problem';
import type { Account, MakerCommand, MakerEvent, RunView } from './worker/protocol';

export interface MakerSnapshot {
  /** null until the worker has answered. */
  account: Account | null;
  run: RunView | null;
  /** Why the last thing about the account did not work. */
  accountProblem: MakerProblem | null;
  /** The answer to the last "price". */
  price: Extract<MakerEvent, { type: 'price' }> | null;
}

const EMPTY: MakerSnapshot = { account: null, run: null, accountProblem: null, price: null };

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
    if (data.type === 'run') set({ ...snapshot, run: data.run });
    else if (data.type === 'price') set({ ...snapshot, price: data });
    else set({ ...snapshot, account: data.account, accountProblem: data.problem });
  });
  worker.postMessage({ type: 'open', database: OPEN_DATABASE } satisfies MakerCommand, []);
  return worker;
}

/** For `useSyncExternalStore`: `subscribe` starts the worker. */
export const maker = {
  send(command: Exclude<MakerCommand, { type: 'open' }>): void {
    start().postMessage(command, []);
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
  await makerStore(OPEN_DATABASE).writeKey(null);
}
