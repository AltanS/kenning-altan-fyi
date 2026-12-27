/**
 * The page's side of the maker. It starts the worker at the first use, keeps what the worker said last, passes
 * commands on, and answers the worker's questions to the models (page-models.ts).
 */
import { OPEN_DATABASE } from '#app/lib/store/app-device';
import { isStillWaiting, startsWaiting } from './go-pending';
import { makerBusy } from './maker-busy';
import type { OldAccountCommand } from './old-account';
import { makerPort } from './page-models';
import { wishDraft } from './wish-draft';
import { answerOverPort } from './worker/port-models';
import type { MakerCommand, MakerEvent, RunView } from './worker/protocol';

export interface MakerSnapshot {
  run: RunView | null;
  /** The worker has said what run it has kept, also when that is none. */
  isRunKnown: boolean;
  /** "Go on" was asked for and waits for the calls from before "Stop". */
  isGoPending: boolean;
}

const EMPTY: MakerSnapshot = { run: null, isRunKnown: false, isGoPending: false };

let worker: Worker | null = null;
/** Ends the questions to the models that are on their way. */
let closePort = (): void => undefined;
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
    makerBusy.set(data.run?.status === 'planning' || data.run?.status === 'making');
    set({ run: data.run, isRunKnown: true, isGoPending: isStillWaiting(snapshot.isGoPending, data.run) });
  });
  const { port1, port2 } = new MessageChannel();
  closePort = answerOverPort(port1, makerPort);
  worker.postMessage({ type: 'open', database: OPEN_DATABASE } satisfies MakerCommand, [port2]);
  return worker;
}

/** For `useSyncExternalStore`: `subscribe` starts the worker. */
export const maker = {
  send(command: Exclude<MakerCommand, { type: 'open' }> | OldAccountCommand): void {
    if (command.type === 'connect' || command.type === 'paste-key' || command.type === 'stay' || command.type === 'disconnect') {
      throw new Error('The maker holds no key any more.');
    }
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

/** For sign-out: nothing goes on that asks a model of the learner. The run stays with the words. */
export function stopMaker(): void {
  closePort();
  worker?.terminate();
  worker = null;
  set(EMPTY);
  makerBusy.set(false);
  wishDraft.clear();
}
