/** The model files that are on this device and that it can run. It reads the packs and loads nothing. */
import type { DetectCapability } from '#app/lib/ai/contracts';
import type { DevicePacks } from '#app/lib/packs/client';
import { canRun, DEVICE_MODELS, modelIdOf, type DeviceModel } from './device-models';

export interface FilesHereDeps {
  packs: Pick<DevicePacks, 'installed'>;
  capability: DetectCapability;
}

export interface FilesHere {
  /** false: no engine of ours runs in this browser, so no file helps. */
  canRunAny: boolean;
  files: DeviceModel[];
}

export async function readFilesHere({ packs, capability }: FilesHereDeps): Promise<FilesHere> {
  const device = await capability();
  const able = DEVICE_MODELS.filter((file) => modelIdOf(file) !== null && canRun(file, device));
  const entries = await Promise.all(able.map(({ packId }) => packs.installed(packId)));
  return { canRunAny: able.length > 0, files: able.filter((_, index) => entries[index] !== null) };
}
