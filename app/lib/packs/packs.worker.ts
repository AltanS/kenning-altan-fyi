/**
 * The download worker, a thin shell around job.ts. A worker is needed because the sync access handle of OPFS
 * exists only here. One worker runs one job.
 */
import { browserJobStorage, sha256Hex, withWebLock } from '#app/lib/packs/browser-storage';
import { runJob } from '#app/lib/packs/job';
import type { PackEntry } from '#app/lib/packs/manifest';
import { toWorkerSchema, type FromWorker, type JobResult } from '#app/lib/packs/messages';

const controller = new AbortController();

const send = (message: FromWorker): void => {
  // oxlint's rule is about window.postMessage, a worker has no target origin.
  globalThis.postMessage(message, {});
};

async function run(entry: PackEntry): Promise<JobResult> {
  return runJob(entry, {
    storage: browserJobStorage(),
    withLock: withWebLock,
    net: {
      fetch: (url, init) => fetch(url, init),
      sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
      sha256: sha256Hex,
      now: () => performance.now(),
    },
    signal: controller.signal,
    onProgress: (received) => send({ type: 'progress', received }),
  });
}

globalThis.addEventListener('message', (event: MessageEvent) => {
  const message = toWorkerSchema.parse(event.data);
  if (message.type === 'abort') {
    controller.abort();
    return;
  }
  void run(message.entry).then(
    (result) => send({ type: 'done', result }),
    (error: Error) => {
      // A bug of ours: the page gets an answer, and the console keeps the reason.
      console.error(error);
      send({ type: 'done', result: { ok: false, reason: 'network' } });
    },
  );
});
