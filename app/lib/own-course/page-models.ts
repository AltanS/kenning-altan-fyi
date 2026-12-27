/**
 * The model layer of this page, for the parts of course mode that are no component: the maker's port, and the names
 * and roles that its screens show.
 *
 * The start of the app gives it (`give`). Until then nothing is connected, and every screen says so.
 */
import { NO_USAGE } from '#app/lib/ai/model/port';
import { appStore } from '#app/lib/store/app-store';
import { factsAbout, type MakerPort, type PageModels } from './model-facts';

const NOBODY: PageModels = {
  port: {
    ask: () => Promise.resolve({ ok: false, problem: 'not-connected', usage: NO_USAGE, retryAfterMs: null, mayHaveRun: false }),
    info: () => Promise.resolve(null),
  },
  connections: {
    list: () => Promise.resolve([]),
    roles: () => Promise.resolve({ tutor: null, fast: null, advanced: null }),
    subscribe: () => () => undefined,
  },
};

let current = NOBODY;
let stopListening = (): void => undefined;
const listeners = new Set<() => void>();

function tell(): void {
  for (const listener of listeners) listener();
}

export const pageModels = {
  give(models: PageModels): void {
    stopListening();
    current = models;
    stopListening = models.connections.subscribe(tell);
    tell();
  },
  read: (): PageModels => current,
  /** Tells when a connection or a role changes, and when the model layer comes. */
  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
};

/** What the page answers to the maker with, besides the word list. It reads the model layer anew for every question. */
export const makerPort: Omit<MakerPort, 'words'> = {
  ask: (ref, request) => current.port.ask(ref, request),
  about: async (ref) => factsAbout({ ...current, ref, classes: (await appStore.kv.get('aiClass')) ?? {} }),
};
