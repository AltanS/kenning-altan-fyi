/** What the offer line needs to know about the model's files. */
import { MODEL_PACKS, type ModelRuntime } from '#app/lib/ai/lm/client';
import type { PackManifest } from '#app/lib/packs/manifest';
import type { KvValues } from '#app/lib/store/ports';

/** Bytes of the model pack and of what it requires. null when the list has no such pack. */
export function modelBytes(manifest: PackManifest, runtime: ModelRuntime): number | null {
  const model = manifest.packs.find((pack) => pack.id === MODEL_PACKS[runtime].model);
  if (model === undefined) return null;
  const required = manifest.packs.filter((pack) => model.requires.includes(pack.id));
  return [model, ...required].flatMap((pack) => pack.files).reduce((sum, file) => sum + file.bytes, 0);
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
