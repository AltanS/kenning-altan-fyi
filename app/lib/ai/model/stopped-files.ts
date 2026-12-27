/**
 * What happens when a model file broke twice on this device: it stays off until a tap in Settings, also after a reload,
 * and its roles go to the other file, when there is one. They MOVE and are not answered by another model in secret,
 * because every screen names the model of the role.
 */
import type { StoppedFiles } from '#app/lib/ai/lm/client';
import { DEVICE_MODELS, modelIdOf, pickInstalled } from '#app/lib/ai/lm/device-models';
import { readFilesHere, type FilesHereDeps } from '#app/lib/ai/lm/files-here';
import type { KeptConnections } from './kept-connections';

export interface StoppedFilesDeps extends FilesHereDeps {
  kept: Pick<KeptConnections, 'stoppedFiles' | 'stopFile' | 'moveRoles'>;
}

function idOfPack(packId: string): string | null {
  const file = DEVICE_MODELS.find((model) => model.packId === packId);
  return file === undefined ? null : modelIdOf(file);
}

export function keepStoppedFiles({ kept, packs, capability }: StoppedFilesDeps): StoppedFiles {
  return {
    list: kept.stoppedFiles,
    async add(packId) {
      await kept.stopFile(packId);
      const { files } = await readFilesHere({ packs, capability });
      const next = pickInstalled({ installed: files.map((file) => file.packId), chosen: null, failed: await kept.stoppedFiles() });
      const from = idOfPack(packId);
      const to = next === null ? null : modelIdOf(next);
      if (from !== null && to !== null) await kept.moveRoles({ from, to });
    },
  };
}
