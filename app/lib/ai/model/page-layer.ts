/**
 * The model layer of a page in a real browser. Only app/lib/shell/start-models.ts makes one.
 *
 * It takes the store and does not import it, because nothing under app/lib/ai may reach a writer of the review log
 * (tests/unit/ai/tutor-writes-nothing.test.ts).
 */
import { detectCapability } from '#app/lib/ai/capability';
import { getDeviceEngine, getPacks } from '#app/lib/ai/device';
import type { Store } from '#app/lib/store/ports';
import { browserModelEnv, createBrowserModel, type BrowserModel } from './adapters/browser';
import { createDeviceDesk } from './adapters/device';
import { openGate } from './gate-channel';
import { linkGate } from './gate-link';
import { keepConnections } from './kept-connections';
import { createModelLayer, type ModelLayer } from './model-layer';
import { bundledModel } from './prices';
import { keepStoppedFiles } from './stopped-files';
import { BROWSER_SURROUNDINGS } from './surroundings';

export interface PageLayerInput extends Pick<Store, 'kv' | 'live'> {
  /** The name of the open database (OPEN_DATABASE of app-device.ts). A kept key lies there. */
  database: string;
}

export interface PageLayer extends ModelLayer {
  /** For Settings: whether the browser brings a model, and the tap that downloads it. */
  browserModel: Pick<BrowserModel, 'status' | 'download'>;
}

export function createPageLayer({ kv, live, database }: PageLayerInput): PageLayer {
  const kept = keepConnections(kv);
  const device = { packs: getPacks(), capability: detectCapability };
  const engine = getDeviceEngine();
  engine.keepStopped(keepStoppedFiles({ kept, ...device }));
  const browserModel = createBrowserModel(browserModelEnv());
  const layer = createModelLayer({
    kept,
    live,
    linkGate: (connection) => linkGate({ connection, database, openChannel: openGate }),
    engines: { device: createDeviceDesk({ engine, ...device, stopped: kept.stoppedFiles, now: () => performance.now() }), browser: browserModel },
    permission: BROWSER_SURROUNDINGS.permission,
    findBundled: bundledModel,
    now: () => Date.now(),
    newId: () => crypto.randomUUID(),
  });
  return { ...layer, browserModel };
}
