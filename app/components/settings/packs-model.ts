/** Which packs Settings lists, and what each state shows. */
import type { PackEntry, PackManifest, PackState } from '#app/lib/packs/manifest';

/** The language model has its own block (ModelSettingsSlot): its pack and its runtimes are not listed here. */
export function listedPacks(manifest: PackManifest): PackEntry[] {
  return manifest.packs.filter((pack) => pack.kind !== 'lm' && pack.runtime === undefined);
}

export function packBytes(pack: PackEntry): number {
  return pack.files.reduce((sum, file) => sum + file.bytes, 0);
}

/** The states that change without the reader doing anything here, so the row looks again. */
export function isMoving(state: PackState): boolean {
  return state.state === 'downloading' || state.state === 'other-tab';
}

const MB = 1_000_000;
const GB = 1_000_000_000;

export interface SizeText {
  key: 'common.mb' | 'common.gb';
  n: string;
}

/** Under one megabyte still reads "1 MB": a zero would say there is nothing. */
export function sizeText(bytes: number, language: string): SizeText {
  if (bytes >= GB) return { key: 'common.gb', n: new Intl.NumberFormat(language, { maximumFractionDigits: 2 }).format(bytes / GB) };
  return { key: 'common.mb', n: new Intl.NumberFormat(language, { maximumFractionDigits: 0 }).format(Math.max(bytes > 0 ? 1 : 0, Math.round(bytes / MB))) };
}
