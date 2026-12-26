/** The page side of the real browser. */
import { browserPackStorage } from '#app/lib/packs/browser-storage';
import { PACKS_CACHE, PACKS_PATH } from '#app/lib/packs/manifest';
import { fromWorkerSchema, type JobResult, type ToWorker } from '#app/lib/packs/messages';
import type { PacksEnv, StartJob } from '#app/lib/packs/ports';

const LEDGER_KEY = 'kenning.packs';
const MANIFEST_URL = `${PACKS_PATH}manifest.json`;

const startWorkerJob: StartJob = (entry, onProgress) => {
  const worker = new Worker(new URL('./packs.worker.ts', import.meta.url), { type: 'module' });
  const send = (message: ToWorker): void => worker.postMessage(message, []);
  const done = new Promise<JobResult>((resolve) => {
    const finish = (result: JobResult): void => {
      worker.terminate();
      resolve(result);
    };
    worker.addEventListener('message', (event: MessageEvent) => {
      const message = fromWorkerSchema.parse(event.data);
      if (message.type === 'progress') return onProgress(message.received);
      finish(message.result);
    });
    // The worker script did not load or it crashed.
    worker.addEventListener('error', () => finish({ ok: false, reason: 'network' }));
  });
  send({ type: 'start', entry });
  return { done, abort: () => send({ type: 'abort' }) };
};

export function browserPacksEnv(): PacksEnv {
  return {
    fetch: (url, init) => fetch(url, init),
    manifestCopy: {
      async read() {
        const kept = await (await caches.open(PACKS_CACHE)).match(MANIFEST_URL);
        return kept ? kept.text() : null;
      },
      async write(text) {
        const headers = { 'content-type': 'application/json' };
        await (await caches.open(PACKS_CACHE)).put(MANIFEST_URL, new Response(text, { headers }));
      },
    },
    ledger: {
      read: () => localStorage.getItem(LEDGER_KEY),
      write: (text) => localStorage.setItem(LEDGER_KEY, text),
    },
    storage: browserPackStorage(),
    async isLockHeld(name) {
      const { held = [] } = await navigator.locks.query();
      return held.some((lock) => lock.name === name);
    },
    startJob: startWorkerJob,
    persist: () => navigator.storage.persist(),
  };
}
