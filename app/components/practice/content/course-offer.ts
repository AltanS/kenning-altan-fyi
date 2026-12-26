/** What it takes to get a course that is not on this device yet. The screens never see a file or a manifest. */
import type { DevicePacks } from '#app/lib/packs/client';
import type { PackEntry } from '#app/lib/packs/manifest';

export type OnProgress = (received: number, total: number) => void;

export interface CourseOffer {
  /**
   * What is left to download for this pack and the packs it needs, null when no such pack is published.
   * Rejects when the list of packs cannot be read, for example without a network.
   */
  bytesToGet: (id: string) => Promise<number | null>;
  /** Downloads the pack and the packs it needs. Rejects when that fails. */
  get: (id: string, onProgress: OnProgress) => Promise<void>;
  /** The same for a pack whose file on this device is broken: that file goes first, or it would count as there. */
  getAgain: (id: string, onProgress: OnProgress) => Promise<void>;
}

const sizeOf = (entry: PackEntry): number => entry.files.reduce((sum, file) => sum + file.bytes, 0);

/** `listed` answers from what is known, so a bad connection does not hold up the plan. */
export type OfferPacks = Pick<DevicePacks, 'listed' | 'installed' | 'download' | 'remove'>;

export function courseOfferOf(packs: OfferPacks): CourseOffer {
  /** The pack after the packs it needs, without those that are on the device. null when it is not published. */
  const missing = async (published: PackEntry[], id: string): Promise<PackEntry[] | null> => {
    const entry = published.find((one) => one.id === id);
    if (entry === undefined) return null;
    if ((await packs.installed(id)) !== null) return [];
    const needed = await Promise.all(entry.requires.map((other) => missing(published, other)));
    const entries = [...needed.flatMap((one) => one ?? []), entry];
    return [...new Map(entries.map((one) => [one.id, one])).values()];
  };

  // The packs client gets what the pack needs too, and counts it in the progress.
  const get: CourseOffer['get'] = (id, onProgress) => packs.download(id, { onProgress });

  return {
    bytesToGet: async (id) => {
      const list = await packs.listed();
      if (list === null) throw new Error('The list of packs is not known on this device');
      const entries = await missing(list.packs, id);
      return entries === null ? null : entries.reduce((sum, entry) => sum + sizeOf(entry), 0);
    },
    get,
    getAgain: async (id, onProgress) => {
      await packs.remove(id);
      await get(id, onProgress);
    },
  };
}
