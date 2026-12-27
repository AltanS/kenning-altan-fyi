/**
 * The model layer of a page in a real browser. Only app/lib/shell/start-models.ts makes one.
 *
 * It takes the store and does not import it, because nothing under app/lib/ai may reach a writer of the review log
 * (tests/unit/ai/tutor-writes-nothing.test.ts).
 */
import { detectCapability } from '#app/lib/ai/capability';
import { getDeviceEngine, getPacks } from '#app/lib/ai/device';
import type { Store } from '#app/lib/store/ports';
import { createDeviceDesk } from './adapters/device';
import type { Desk } from './desks';
import { openGate } from './gate-channel';
import { linkGate } from './gate-link';
import { keepConnections } from './kept-connections';
import { createModelLayer, type ModelLayer } from './model-layer';
import { NO_USAGE } from './port';
import { bundledModel } from './prices';
import { keepStoppedFiles } from './stopped-files';
import { BROWSER_SURROUNDINGS } from './surroundings';

/** STANDS IN until the adapter of the browser's own model is here (GATES). It says so and does nothing. */
const NOT_BUILT: Desk = {
  check: () => Promise.resolve({ ok: false, problem: 'not-supported' }),
  ask: () => Promise.resolve({ ok: false, problem: 'not-supported', usage: NO_USAGE, retryAfterMs: null, mayHaveRun: false }),
};

export interface PageLayerInput extends Pick<Store, 'kv' | 'live'> {
  /** The name of the open database (OPEN_DATABASE of app-device.ts). A kept key lies there. */
  database: string;
}

export function createPageLayer({ kv, live, database }: PageLayerInput): ModelLayer {
  const kept = keepConnections(kv);
  const device = { packs: getPacks(), capability: detectCapability };
  const engine = getDeviceEngine();
  engine.keepStopped(keepStoppedFiles({ kept, ...device }));
  return createModelLayer({
    kept,
    live,
    linkGate: (connection) => linkGate({ connection, database, openChannel: openGate }),
    engines: { device: createDeviceDesk({ engine, ...device, stopped: kept.stoppedFiles, now: () => performance.now() }), browser: NOT_BUILT },
    permission: BROWSER_SURROUNDINGS.permission,
    findBundled: bundledModel,
    now: () => Date.now(),
    newId: () => crypto.randomUUID(),
  });
}
