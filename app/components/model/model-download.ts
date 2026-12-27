/**
 * The model file that is on its way to this device. It lives outside the screens, so that it goes on, and Pause still
 * works, after the learner has left the one where it began. One file at a time.
 */
import { DEVICE_MODELS, type DeviceModel } from '#app/lib/ai/lm/device-models';
import type { DevicePacks } from '#app/lib/packs/client';
import type { PackFailure, PackState } from '#app/lib/packs/manifest';
import { reportError } from '#app/lib/report-error';
import type { ModelArrival } from './tutor-services';

export type DownloadFault = Exclude<PackFailure, 'cancelled'> | 'other-tab';

export interface Arriving {
  packId: string;
  doneBytes: number;
  totalBytes: number;
  isPaused: boolean;
  /** Why it stands still. null: the learner paused it, or it runs. */
  fault: DownloadFault | null;
}

/** What Settings needs beside the port that the screens have. */
export interface ModelDownload extends ModelArrival {
  read: () => Arriving | null;
  /** Resolves when the file is here, or when it stands still. */
  start: (packId: string) => Promise<void>;
  /** The half file was removed. */
  forget: (packId: string) => void;
}

export interface ModelDownloadDeps {
  getPacks: () => Pick<DevicePacks, 'state' | 'download'>;
  /** Runs before `read` says null, so whoever waits for that finds the model in its role. */
  onHere: (model: DeviceModel) => Promise<void>;
}

function deviceModel(packId: string): DeviceModel {
  const model = DEVICE_MODELS.find((row) => row.packId === packId);
  if (model === undefined) throw new Error('No model file ' + packId);
  return model;
}

/** null: nothing of the file is on its way any more. */
function standing({ packId, bytes }: DeviceModel, state: PackState): Arriving | null {
  const still = { packId, totalBytes: bytes, isPaused: true };
  if (state.state === 'other-tab') return { ...still, doneBytes: 0, fault: 'other-tab' };
  if (state.state === 'paused') return { ...still, doneBytes: state.received, totalBytes: state.total, fault: null };
  if (state.state !== 'failed' || state.failure === 'cancelled') return null;
  return { ...still, doneBytes: state.received, fault: state.failure };
}

export function createModelDownload({ getPacks, onHere }: ModelDownloadDeps): ModelDownload {
  let arriving: Arriving | null = null;
  let running: AbortController | null = null;
  let hasLooked = false;
  const listeners = new Set<() => void>();

  function show(next: Arriving | null): void {
    arriving = next;
    for (const listener of listeners) listener();
  }

  /** A file that an earlier visit left half done. */
  async function look(): Promise<void> {
    for (const model of DEVICE_MODELS) {
      const state = await getPacks().state(model.packId);
      if (arriving !== null) return;
      if (state.state === 'paused') show(standing(model, state));
    }
  }

  async function start(packId: string): Promise<void> {
    const model = deviceModel(packId);
    const own = new AbortController();
    running?.abort();
    running = own;
    const doneBytes = arriving?.packId === packId ? arriving.doneBytes : 0;
    show({ packId, doneBytes, totalBytes: model.bytes, isPaused: false, fault: null });
    try {
      await getPacks().download(packId, {
        signal: own.signal,
        onProgress: (received, total) => {
          if (running === own) show({ packId, doneBytes: received, totalBytes: total, isPaused: false, fault: null });
        },
      });
    } catch (cause) {
      if (running !== own) return;
      running = null;
      // A pause is the learner's own doing. Any other end shows in the state of the pack.
      if (!own.signal.aborted) reportError(cause, { operation: 'download-model' });
      show(standing(model, await getPacks().state(packId)));
      return;
    }
    running = null;
    try {
      await onHere(model);
    } catch (cause) {
      reportError(cause, { operation: 'use-new-model' });
    }
    show(null);
  }

  return {
    read: () => arriving,
    subscribe(listener) {
      listeners.add(listener);
      if (!hasLooked) {
        hasLooked = true;
        look().catch((cause: Error) => reportError(cause, { operation: 'find-half-model' }));
      }
      return () => void listeners.delete(listener);
    },
    pause: () => running?.abort(),
    goOn: () => {
      if (arriving !== null) void start(arriving.packId);
    },
    start,
    forget(packId) {
      if (arriving?.packId === packId) show(null);
    },
  };
}
