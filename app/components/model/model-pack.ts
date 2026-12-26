/** The decisions about the model's files that the Settings rows and the offer line share. */
import { MODEL_PACKS, type ModelRuntime } from '#app/lib/ai/lm/client';
import type { PackFailure, PackManifest, PackState } from '#app/lib/packs/manifest';
import type { KvValues } from '#app/lib/store/ports';

export const MODEL_MEMORY = { litert: '4 GB', wllama: '7 GB' } as const satisfies Record<ModelRuntime, string>;

/** Bytes of the model pack and of what it requires. null when the list has no such pack. */
export function modelBytes(manifest: PackManifest, runtime: ModelRuntime): number | null {
  const model = manifest.packs.find((pack) => pack.id === MODEL_PACKS[runtime].model);
  if (model === undefined) return null;
  const required = manifest.packs.filter((pack) => model.requires.includes(pack.id));
  return [model, ...required].flatMap((pack) => pack.files).reduce((sum, file) => sum + file.bytes, 0);
}

const FAILURE_KEYS = {
  network: 'settingsNetwork',
  hash: 'settingsDamaged',
  'no-room': 'settingsNoRoom',
  evicted: 'settingsEvicted',
} as const satisfies Record<Exclude<PackFailure, 'cancelled'>, string>;

export type ModelRow =
  | { kind: 'get'; problem: (typeof FAILURE_KEYS)[keyof typeof FAILURE_KEYS] | null }
  | { kind: 'downloading' | 'paused'; done: number; total: number }
  | { kind: 'ready' }
  | { kind: 'other-tab' };

export function modelRow(state: PackState): ModelRow {
  if (state.state === 'ready') return { kind: 'ready' };
  if (state.state === 'other-tab') return { kind: 'other-tab' };
  if (state.state === 'absent') return { kind: 'get', problem: null };
  if (state.state === 'failed') {
    return { kind: 'get', problem: state.failure === 'cancelled' ? null : FAILURE_KEYS[state.failure] };
  }
  return { kind: state.state, done: state.received, total: state.total };
}

/** Sentences a reader translates before the offer line shows. */
const OFFER_AFTER = 5;

export interface OfferFacts {
  hasOpenFeature: boolean;
  isOnDevice: boolean;
  translated: number | undefined;
  offer: KvValues['modelOffer'] | undefined;
}

export function shouldOffer({ hasOpenFeature, isOnDevice, translated, offer }: OfferFacts): boolean {
  if (!hasOpenFeature || isOnDevice) return false;
  if (offer === 'refused' || offer === 'accepted') return false;
  return (translated ?? 0) >= OFFER_AFTER;
}
