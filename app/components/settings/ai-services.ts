/**
 * What the AI section and the sheet of the first model work with. A test hands in fakes.
 *
 * THE APP MAKES IT ONCE, where it makes the services of the tutor (app/components/model/start-ai.ts), and gives it to
 * SettingsPage (app-ai.ts) and to createFirstModelSheet. `download` is also the `arrival` of TutorServices.
 */
import { createBrowserDownload, type BrowserDownload } from '#app/components/model/browser-download';
import { createModelDownload, type ModelDownload } from '#app/components/model/model-download';
import { takeInUse } from '#app/components/model/device-files';
import { detectCapability } from '#app/lib/ai/capability';
import type { DetectCapability } from '#app/lib/ai/contracts';
import { getLanguageModel, getPacks } from '#app/lib/ai/device';
import type { PageLayer } from '#app/lib/ai/model/page-layer';
import type { Connections, ModelPort } from '#app/lib/ai/model/port';
import { signInReturn, startSignIn } from '#app/lib/ai/model/sign-in';
import type { Tutor } from '#app/lib/ai/tutor/contracts';
import type { DevicePacks } from '#app/lib/packs/client';
import { readAiBrowser, type AiBrowser } from './ai-browser';

export interface AiServices {
  connections: Connections;
  info: ModelPort['info'];
  /** What our tests say about a family of models. */
  infoOf: Tutor['infoOf'];
  getPacks: () => Pick<DevicePacks, 'listed' | 'state' | 'remove'>;
  download: ModelDownload;
  /** Takes the model of this device out of memory. A file that is in use cannot be removed. */
  stopDeviceModel: () => Promise<void>;
  detectCapability: DetectCapability;
  readBrowser: () => Promise<AiBrowser>;
  /** The model that the browser gets for itself. */
  browserDownload: BrowserDownload;
  startSignIn: typeof startSignIn;
  signInReturn: Pick<typeof signInReturn, 'read' | 'finish'>;
  /** Where this page is. */
  here: () => { origin: string; path: string };
  /** Leaves the app. */
  leave: (address: string) => void;
}

export interface AiServicesInput extends Pick<AiServices, 'connections' | 'info' | 'infoOf'>, Pick<PageLayer, 'browserModel'> {}

/** The real ones, around the parts that the model layer and the tutor make. */
export function createAiServices({ connections, info, infoOf, browserModel }: AiServicesInput): AiServices {
  return {
    connections,
    info,
    infoOf,
    getPacks,
    download: createModelDownload({ getPacks, onHere: (model) => takeInUse({ connections, packs: getPacks() }, model) }),
    stopDeviceModel: async () => (await getLanguageModel())?.unload(),
    detectCapability,
    readBrowser: () => readAiBrowser(browserModel),
    browserDownload: createBrowserDownload({ browserModel, connections }),
    startSignIn,
    signInReturn,
    here: () => ({ origin: window.location.origin, path: window.location.pathname + window.location.search + window.location.hash }),
    leave: (address) => window.location.assign(address),
  };
}
