/**
 * The model layer of a page in a real browser. Only app/lib/shell/start-models.ts makes one.
 *
 * It takes the store and does not import it, because nothing under app/lib/ai may reach a writer of the review log
 * (tests/unit/ai/tutor-writes-nothing.test.ts).
 */
import type { Store } from '#app/lib/store/ports';
import { browserModelEnv, createBrowserModel, type BrowserModel } from './adapters/browser';
import type { Desk } from './desks';
import { openGate } from './gate-channel';
import { linkGate } from './gate-link';
import { createModelLayer, type ModelLayer } from './model-layer';
import { NO_USAGE } from './port';
import { bundledModel } from './prices';
import { BROWSER_SURROUNDINGS } from './surroundings';

/** STANDS IN until the adapter of the device model is here. It says so and does nothing. */
const NOT_BUILT: Desk = {
  check: () => Promise.resolve({ ok: false, problem: 'not-supported' }),
  ask: () => Promise.resolve({ ok: false, problem: 'not-supported', usage: NO_USAGE, retryAfterMs: null, mayHaveRun: false }),
};

export interface PageLayerInput extends Pick<Store, 'kv' | 'live'> {
  /** The name of the open database (OPEN_DATABASE of app-device.ts). A kept key lies there. */
  database: string;
}

export interface PageLayer extends ModelLayer {
  /** For Settings: whether the browser brings a model, and the tap that downloads it. */
  browserModel: Pick<BrowserModel, 'status' | 'download'>;
}

export function createPageLayer({ kv, live, database }: PageLayerInput): PageLayer {
  const browserModel = createBrowserModel(browserModelEnv());
  const layer = createModelLayer({
    kv,
    live,
    linkGate: (connection) => linkGate({ connection, database, openChannel: openGate }),
    engines: { device: NOT_BUILT, browser: browserModel },
    permission: BROWSER_SURROUNDINGS.permission,
    findBundled: bundledModel,
    now: () => Date.now(),
    newId: () => crypto.randomUUID(),
  });
  return { ...layer, browserModel };
}
