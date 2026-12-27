/**
 * The model layer of this page. app/components/model/start-ai.ts calls `startModels` once and hands the answer to the
 * services of the tutor and of Settings. Course mode reads its models without a component, so it gets them here.
 *
 * It starts no gate, asks nobody and reads only the values of this device.
 */
import { createPageLayer } from '#app/lib/ai/model/page-layer';
import type { ModelLayer } from '#app/lib/ai/model/model-layer';
import { pageModels } from '#app/lib/own-course/page-models';
import { OPEN_DATABASE } from '#app/lib/store/app-device';
import { appStore } from '#app/lib/store/app-store';

let layer: ModelLayer | null = null;

/** The same layer at every call: two would start two gates for one connection, each with a key of its own. */
export function startModels(): ModelLayer {
  if (layer !== null) return layer;
  layer = createPageLayer({ kv: appStore.kv, live: appStore.live, database: OPEN_DATABASE });
  pageModels.give(layer);
  return layer;
}
