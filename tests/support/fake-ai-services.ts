/** Everything that the AI section needs, for a device of the test's choice. No browser, no disk and no download behind it. */
import { createBrowserDownload } from '#app/components/model/browser-download';
import { createModelDownload, type ModelDownload } from '#app/components/model/model-download';
import { takeInUse } from '#app/components/model/device-files';
import type { AiBrowser } from '#app/components/settings/ai-browser';
import type { AiServices, AiServicesInput } from '#app/components/settings/ai-services';
import type { Capability } from '#app/lib/ai/contracts';
import { DEVICE_MODELS, modelIdOf } from '#app/lib/ai/lm/device-models';
import type { ModelInfo, ModelRef } from '#app/lib/ai/model/port';
import type { InfoLine } from '#app/lib/ai/tutor/ask-table';
import type { PackManifest, PackState } from '#app/lib/packs/manifest';
import { createFakeConnections, type FakeConnections } from './fake-connections';

const COMPUTER: Capability = {
  tier: 'c',
  reason: 'laptop',
  webgpu: true,
  mobile: false,
  browserTranslator: false,
  isolated: true,
  cores: 16,
  memoryGB: 16,
  freeBytes: null,
  persisted: true,
};

const NO_BROWSER_MODEL: AiServicesInput['browserModel'] = {
  status: () => Promise.resolve({ state: 'unavailable' }),
  download: () => Promise.reject(new Error('This browser brings no model.')),
};

/** The devices that the drawn screens show. */
export const FAKE_DEVICES = {
  computer: COMPUTER,
  bigComputer: { ...COMPUTER, memoryGB: 32 },
  phone: { ...COMPUTER, tier: 'b', reason: 'phone', mobile: true, memoryGB: 8 },
  oldPhone: { ...COMPUTER, tier: 'a', reason: 'phone', webgpu: false, mobile: true, memoryGB: 4 },
} as const satisfies Record<string, Capability>;

export const CHROME: AiBrowser = { reachesThisComputer: true, reachesHomeNetwork: true, langs: [] };
export const SAFARI: AiBrowser = { reachesThisComputer: false, reachesHomeNetwork: false, langs: [] };

// ───────────────────────── the model files ─────────────────────────

interface RunningFile {
  packId: string;
  onProgress: (received: number, total: number) => void;
  finish: () => void;
  fail: (state: PackState) => void;
}

export interface FakePacks {
  states: Map<string, PackState>;
  removed: string[];
  state: (id: string) => Promise<PackState>;
  listed: () => Promise<PackManifest>;
  remove: (id: string) => Promise<void>;
  download: (id: string, opts?: { signal?: AbortSignal; onProgress?: (received: number, total: number) => void }) => Promise<void>;
  /** The download that runs, for the test to move on, to end or to break. */
  running: () => RunningFile;
}

const READY: PackState = { state: 'ready', version: '1' };

function manifestOf(ids: readonly string[]): PackManifest {
  const packs = ids.map((id) => ({ id, kind: 'lm' as const, version: '1', files: [], requires: [], resumable: true, licence: '', attribution: '' }));
  return { manifestVersion: 1, generatedAt: '', packs };
}

/** `here`: the model files that are on the disk. */
export function createFakePacks({ here = [], states = [] }: { here?: readonly string[]; states?: readonly (readonly [string, PackState])[] } = {}): FakePacks {
  const known = new Map<string, PackState>([...here.map((id) => [id, READY] as const), ...states]);
  const removed: string[] = [];
  let running: RunningFile | null = null;
  return {
    states: known,
    removed,
    state: async (id) => known.get(id) ?? { state: 'absent' },
    listed: async () => manifestOf(DEVICE_MODELS.map(({ packId }) => packId)),
    async remove(id) {
      removed.push(id);
      known.delete(id);
    },
    download: (id, { signal, onProgress = () => undefined } = {}) =>
      new Promise((resolve, reject) => {
        let at = { received: 0, total: 0 };
        const stop = (state: PackState): void => {
          known.set(id, state);
          reject(new Error('The download ended as ' + state.state));
        };
        signal?.addEventListener('abort', () => stop({ state: 'paused', ...at }), { once: true });
        running = {
          packId: id,
          onProgress(received, total) {
            at = { received, total };
            onProgress(received, total);
          },
          finish() {
            known.set(id, READY);
            resolve();
          },
          fail: stop,
        };
      }),
    running() {
      if (running === null) throw new Error('Nothing is on its way.');
      return running;
    },
  };
}

/** The id that a file of this device has as a model. */
export function fileModel(packId: string): string {
  const model = DEVICE_MODELS.find((row) => row.packId === packId);
  const id = model === undefined ? null : modelIdOf(model);
  if (id === null) throw new Error('No model file ' + packId);
  return id;
}

// ───────────────────────── what our tests say ─────────────────────────

/** Of 100 lines, by family. The numbers of the drawn screens. */
const RESULTS: ReadonlyMap<string, { wrong: number; misfit: number }> = new Map([
  ['gemma-4-e4b', { wrong: 5, misfit: 34 }],
  ['claude', { wrong: 3, misfit: 13 }],
  ['gemini-flash', { wrong: 9, misfit: 12 }],
  ['mistral-flash', { wrong: 6, misfit: 16 }],
]);

export const fakeInfoOf: AiServices['infoOf'] = ({ family, lang }): InfoLine => {
  const result = RESULTS.get(family);
  if (result === undefined) return { standing: 'untested', family, lang, samples: null, wrong: null, misfit: null, readBy: null };
  return { standing: 'judged', family, lang, samples: 100, ...result, readBy: null };
};

// ───────────────────────── all of it ─────────────────────────

export interface FakeAiServices extends AiServices {
  connections: FakeConnections;
  packs: FakePacks;
  download: ModelDownload;
  /** The addresses that the app was left for. */
  left: string[];
}

export interface FakeAiInput {
  connections?: FakeConnections;
  packs?: FakePacks;
  capability?: Capability;
  browser?: AiBrowser;
  browserModel?: AiServicesInput['browserModel'];
  info?: (ref: ModelRef) => ModelInfo | null;
  path?: string;
}

export function createFakeAiServices(input: FakeAiInput = {}): FakeAiServices {
  const { connections = createFakeConnections(), packs = createFakePacks(), capability = COMPUTER, browser = CHROME, browserModel = NO_BROWSER_MODEL, info = () => null, path = '/translate#en-tr/school' } = input;
  const left: string[] = [];
  return {
    connections,
    packs,
    left,
    info: async (ref) => info(ref),
    infoOf: fakeInfoOf,
    getPacks: () => packs,
    download: createModelDownload({ getPacks: () => packs, onHere: (model) => takeInUse({ connections, packs }, model) }),
    stopDeviceModel: async () => undefined,
    detectCapability: async () => capability,
    readBrowser: async () => browser,
    browserDownload: createBrowserDownload({ browserModel, connections }),
    startSignIn: async ({ connectionId }) => 'https://openrouter.ai/auth?for=' + connectionId,
    signInReturn: { read: () => null, finish: () => undefined },
    here: () => ({ origin: 'https://kenning.altan.fyi', path }),
    leave: (address) => void left.push(address),
  };
}
